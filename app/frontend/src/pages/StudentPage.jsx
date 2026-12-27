import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Upload,
  Button,
  Typography,
  Spin,
  Row,
  Col,
  Alert,
  Progress,
  Modal,
  Input,
  message
} from "antd";
import {
  AudioOutlined,
  CloudUploadOutlined,
  LogoutOutlined,
  TrophyOutlined,
  InfoCircleOutlined,
  ExclamationCircleFilled,
  PauseCircleOutlined,
  PlayCircleOutlined,
  StopOutlined,
  RedoOutlined,
  CheckCircleFilled
} from "@ant-design/icons";
import client, { getErrorMessage } from "../api/client";
import { useAuth } from "../context/AuthContext";
import StoryLayout from "../components/story/StoryLayout";
import AudioTabs from "../components/story/AudioTabs";
import { WavRecorder, formatDuration } from "../utils/wavRecorder";
import "../styles/student.css";

const { Title, Text } = Typography;
const { Dragger } = Upload;

const MAX_SIZE = 30_000_000;
const MIN_RECORD_SECONDS = 5;
const MAX_RECORD_SECONDS = 600; // 10 min (~19 MB 16kHz mono WAV)
const ALLOWED_EXT = [".mp3", ".wav", ".m4a"];
const METER_WEIGHTS = [0.38, 0.62, 0.85, 1, 0.92, 1, 0.85, 0.62, 0.38];

export default function StudentPage() {
  const { user, logout } = useAuth();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);

  // Submission mode: "record" (现场录音) | "upload" (上传音频文件)
  const [mode, setMode] = useState("record");
  const [workTitle, setWorkTitle] = useState("");
  const [showRules, setShowRules] = useState(false);

  // Upload file state
  const [selectedFile, setSelectedFile] = useState(null);
  const [selectedFileUrl, setSelectedFileUrl] = useState("");

  // Live recording state
  const [recordState, setRecordState] = useState("idle"); // idle | starting | recording | paused | recorded
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordedFile, setRecordedFile] = useState(null);
  const [recordedUrl, setRecordedUrl] = useState("");
  const [recordedDuration, setRecordedDuration] = useState(0);
  const [recordError, setRecordError] = useState("");

  // Submitting state
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);

  const recorderRef = useRef(null);
  const meterRef = useRef(null);
  const timerRef = useRef(null);
  const recordedUrlRef = useRef("");
  const selectedFileUrlRef = useRef("");
  const previewRef = useRef(null);
  const titleRef = useRef(null);

  const fetchSubmission = useCallback(async () => {
    try {
      const res = await client.get("/student/submission");
      setData(res.data);
    } catch (err) {
      message.error(getErrorMessage(err, "获取提交状态失败"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSubmission();
  }, [fetchSubmission]);

  useEffect(() => {
    if (!data || (data.status !== "pending" && data.status !== "scoring")) {
      return undefined;
    }
    const timer = setInterval(fetchSubmission, 3000);
    return () => clearInterval(timer);
  }, [data?.status, fetchSubmission]);

  // Cleanup active recorder, timers, and object URLs on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      recorderRef.current?.cancel();
      recorderRef.current = null;
      if (recordedUrlRef.current) URL.revokeObjectURL(recordedUrlRef.current);
      if (selectedFileUrlRef.current) URL.revokeObjectURL(selectedFileUrlRef.current);
    };
  }, []);

  const clearRecordedAudio = useCallback(() => {
    if (recordedUrlRef.current) {
      URL.revokeObjectURL(recordedUrlRef.current);
      recordedUrlRef.current = "";
    }
    setRecordedUrl("");
    setRecordedFile(null);
    setRecordedDuration(0);
    setRecordSeconds(0);
    setRecordState("idle");
    setRecordError("");
  }, []);

  const clearSelectedFile = useCallback(() => {
    if (selectedFileUrlRef.current) {
      URL.revokeObjectURL(selectedFileUrlRef.current);
      selectedFileUrlRef.current = "";
    }
    setSelectedFileUrl("");
    setSelectedFile(null);
  }, []);

  const stopRecordingTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const handleStopRecording = useCallback(() => {
    stopRecordingTimer();
    const rec = recorderRef.current;
    if (!rec) {
      setRecordState("idle");
      return;
    }
    const { file, blob, durationSec } = rec.stop(`${user?.real_name || "云美故事"}_故事录音`);
    recorderRef.current = null;

    if (!file || file.size <= 44 || durationSec < MIN_RECORD_SECONDS) {
      message.warning("录音不足 5 秒，请重新录制完整故事");
      setRecordState("idle");
      setRecordSeconds(0);
      return;
    }

    if (file.size > MAX_SIZE) {
      message.error("录音文件超过 30 MB 上限，请分段或缩短时长后重新录制");
      setRecordState("idle");
      setRecordSeconds(0);
      return;
    }

    if (recordedUrlRef.current) {
      URL.revokeObjectURL(recordedUrlRef.current);
    }
    const url = URL.createObjectURL(blob);
    recordedUrlRef.current = url;
    setRecordedUrl(url);
    setRecordedFile(file);
    setRecordedDuration(Math.max(1, Math.round(durationSec)));
    setRecordState("recorded");
    message.success("录音完成，可以先试听确认后再提交");
  }, [user?.real_name]);

  const startRecordingTimer = useCallback(() => {
    stopRecordingTimer();
    timerRef.current = setInterval(() => {
      setRecordSeconds((prev) => {
        if (prev + 1 >= MAX_RECORD_SECONDS) {
          message.info("已达到单次最长录音时长（10分钟），已自动完成录音");
          setTimeout(() => handleStopRecording(), 0);
          return MAX_RECORD_SECONDS;
        }
        return prev + 1;
      });
    }, 1000);
  }, [handleStopRecording]);

  const handleStartRecording = async () => {
    if (recorderRef.current) return;
    setRecordError("");
    setRecordState("starting");
    const rec = new WavRecorder({
      // The meter updates every frame. Keep it independent of the form and 3D scene.
      onLevel: level => meterRef.current?.style.setProperty("--level", level)
    });
    recorderRef.current = rec;
    try {
      await rec.start();
      if (recorderRef.current !== rec) {
        rec.cancel();
        return;
      }
      setRecordSeconds(0);
      setRecordState("recording");
      startRecordingTimer();
    } catch (err) {
      rec.cancel();
      if (recorderRef.current !== rec) return;
      recorderRef.current = null;
      setRecordState("idle");
      const msg = err?.message || "无法启动录音，请检查麦克风权限";
      setRecordError(msg);
      message.error(msg);
    }
  };

  const handlePauseRecording = () => {
    if (!recorderRef.current || recordState !== "recording") return;
    recorderRef.current.pause();
    stopRecordingTimer();
    setRecordState("paused");
  };

  const handleResumeRecording = () => {
    if (!recorderRef.current || recordState !== "paused") return;
    recorderRef.current.resume();
    startRecordingTimer();
    setRecordState("recording");
  };

  const handleCancelRecording = () => {
    stopRecordingTimer();
    if (recorderRef.current) {
      recorderRef.current.cancel();
      recorderRef.current = null;
    }
    clearRecordedAudio();
  };

  const handleBeforeUpload = (file) => {
    const dotIdx = file.name.lastIndexOf(".");
    const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : "";
    if (!ALLOWED_EXT.includes(ext)) {
      message.error("仅支持 MP3、WAV、M4A 格式音频文件");
      return Upload.LIST_IGNORE;
    }
    if (file.size <= 0) {
      message.error("文件为空，请重新选择");
      return Upload.LIST_IGNORE;
    }
    if (file.size > MAX_SIZE) {
      message.error("单个音频文件不能超过 30 MB");
      return Upload.LIST_IGNORE;
    }
    if (selectedFileUrlRef.current) {
      URL.revokeObjectURL(selectedFileUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    selectedFileUrlRef.current = url;
    setSelectedFileUrl(url);
    setSelectedFile(file);
    return false;
  };

  const activeFile = mode === "record" ? recordedFile : selectedFile;
  const recordingBusy = ["starting", "recording", "paused"].includes(recordState);
  const trimmedTitle = workTitle.trim();

  const handleUpload = async () => {
    if (!trimmedTitle) {
      message.warning("请先填写作品名称");
      return;
    }
    if (!activeFile) {
      message.warning(mode === "record" ? "请先录制故事音频" : "请先选择故事音频文件");
      return;
    }
    // Some browsers cannot decode ADTS files named .mp3. Let the server check
    // when metadata is unavailable.
    const seconds = previewRef.current?.duration;
    if (mode === "upload" && Number.isFinite(seconds) && seconds < MIN_RECORD_SECONDS) {
      message.warning("录音不足 5 秒，请选择完整的故事录音");
      return;
    }
    previewRef.current?.pause();
    const formData = new FormData();
    formData.append("work_title", trimmedTitle);
    formData.append("file", activeFile);
    setUploading(true);
    setUploadPercent(0);
    try {
      await client.post("/student/submission", formData, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 300000,
        onUploadProgress: (evt) => {
          if (evt.total) {
            setUploadPercent(Math.min(99, Math.round((evt.loaded * 100) / evt.total)));
          }
        }
      });
      setUploadPercent(100);
      message.success("文件上传完成，系统正在评分");
      setWorkTitle("");
      clearSelectedFile();
      clearRecordedAudio();
      await fetchSubmission();
    } catch (err) {
      message.error(getErrorMessage(err, "上传失败，正在核对提交状态"));
      await fetchSubmission();
    } finally {
      setUploading(false);
      setUploadPercent(0);
    }
  };

  const schoolLabel = data?.school_name || user?.school_name || "";
  const classLabel =
    data?.class_name ||
    (user?.grade && user?.class_no ? `${user.grade}年级${user.class_no}班` : "");

  const renderPreview = (file, url, isRecording) => (
    <div className="studio-preview">
      <div className="studio-preview-summary">
        <strong><CheckCircleFilled />{isRecording ? "录音已就绪" : "音频已就绪"}</strong>
        <span>{isRecording && `${formatDuration(recordedDuration)} · `}{(file.size / 1024 / 1024).toFixed(2)} MB</span>
      </div>
      <audio ref={previewRef} controls src={url} preload="metadata" aria-label="试听故事音频" />
      <div className="studio-preview-name">
        <span title={file.name}>{file.name}</span>
        <Button type="link" icon={<RedoOutlined />} disabled={uploading}
          onClick={isRecording ? clearRecordedAudio : clearSelectedFile}>
          {isRecording ? "重新录制" : "重新选择"}
        </Button>
      </div>
    </div>
  );

  const renderRecorderPanel = () => {
    if (recordedFile) return renderPreview(recordedFile, recordedUrl, true);

    if (recordState === "idle" || recordState === "starting") {
      const starting = recordState === "starting";
      return (
        <div className="studio-start">
          <button type="button" className="studio-mic" onClick={handleStartRecording}
            disabled={uploading || starting} aria-label="开始录音">
            <span className="studio-mic-art" aria-hidden="true">
              <svg viewBox="0 0 280 52" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round">
                <path d="M5 25v2m8-6v10m8-14v18m8-11v4m8-16v28m8-35v42m8-30v18m8-13v8m8-19v30m8-23v16m8-11v6" />
                <path transform="translate(280) scale(-1 1)" d="M5 25v2m8-6v10m8-14v18m8-11v4m8-16v28m8-35v42m8-30v18m8-13v8m8-19v30m8-23v16m8-11v6" />
              </svg>
              <span className="studio-mic-face"><AudioOutlined /></span>
            </span>
            <strong>{starting ? "正在开启麦克风…" : "点击开始录音"}</strong>
          </button>
          <p>至少 30 个汉字，录音 5 秒至 10 分钟</p>
          {recordError && <Alert type="error" showIcon message={recordError} />}
        </div>
      );
    }

    const isPaused = recordState === "paused";
    return (
      <div className="studio-recording">
        <div className="studio-record-status" data-paused={isPaused}>
          {isPaused ? "录音已暂停" : "正在录音"}
        </div>
        <div className="studio-timer">
          <span>{formatDuration(recordSeconds)}</span>
          <div className="studio-meter" ref={meterRef} aria-hidden="true">
            {METER_WEIGHTS.map((weight, i) => <i key={i} style={{ "--weight": weight }} />)}
          </div>
        </div>
        <div className="studio-controls">
          <Button onClick={isPaused ? handleResumeRecording : handlePauseRecording}
            icon={isPaused ? <PlayCircleOutlined /> : <PauseCircleOutlined />}>
            {isPaused ? "继续录音" : "暂停"}
          </Button>
          <Button type="primary" icon={<StopOutlined />} onClick={handleStopRecording}>完成录音</Button>
          <Button danger icon={<RedoOutlined />} onClick={handleCancelRecording}>重录</Button>
        </div>
      </div>
    );
  };

  const renderUploadPanel = () => selectedFile
    ? renderPreview(selectedFile, selectedFileUrl, false)
    : (
      <Dragger
        accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/mp4,audio/x-m4a"
        maxCount={1}
        beforeUpload={handleBeforeUpload}
        showUploadList={false}
        disabled={uploading}
      >
        <CloudUploadOutlined />
        <strong>选择音频文件</strong>
        <p>MP3、WAV、M4A · 最大 30 MB</p>
      </Dragger>
    );

  const renderStage = () => {
    if (loading) {
      return (
        <div style={{ textAlign: "center", padding: "64px 0" }}>
          <Spin size="large" />
          <div style={{ marginTop: 14, color: "var(--yh-text-secondary)" }}>正在加载讲演台...</div>
        </div>
      );
    }

    const status = data?.status || "not_submitted";

    if (status === "not_submitted") {
      return (
        <>
          <AudioTabs mode={mode} disabled={uploading || recordingBusy} onChange={next => {
            if (mode === next) return;
            previewRef.current?.pause();
            setMode(next);
          }} />
          <div className="studio-title">
            <label htmlFor="yh-work-title-input">作品名称 <span aria-hidden="true">*</span></label>
            <button type="button" onClick={() => setShowRules(true)}>
              <InfoCircleOutlined /> 提交须知
            </button>
          </div>
          <Input
            id="yh-work-title-input"
            ref={titleRef}
            aria-required="true"
            size="large"
            maxLength={100}
            showCount
            allowClear
            placeholder="例如《狐假虎威》"
            value={workTitle}
            onChange={e => setWorkTitle(e.target.value)}
            disabled={uploading}
          />

          <section role="tabpanel" id="panel-record" aria-labelledby="tab-record" hidden={mode !== "record"}>
            {mode === "record" && renderRecorderPanel()}
          </section>
          <section role="tabpanel" id="panel-upload" aria-labelledby="tab-upload" hidden={mode !== "upload"}>
            {mode === "upload" && renderUploadPanel()}
          </section>

          <div className="studio-feedback" aria-live="polite">
            {uploading ? <Progress percent={uploadPercent} status="active" /> : !trimmedTitle && (
              <button type="button" id="studio-title-hint" onClick={() => titleRef.current?.focus()}>
                <ExclamationCircleFilled />请先填写作品名称
              </button>
            )}
          </div>
          <Button
            type="primary"
            block
            size="large"
            className="yh-student-submit-btn"
            onClick={handleUpload}
            loading={uploading}
            aria-describedby={!trimmedTitle && !uploading ? "studio-title-hint" : undefined}
            disabled={!activeFile || !trimmedTitle || recordingBusy}
          >
            确认提交故事音频
          </Button>
          <p className="studio-note">每人仅可提交一次，请先试听确认</p>
          <Modal open={showRules} title="提交须知" centered width={380}
            onCancel={() => setShowRules(false)}
            footer={<Button type="primary" onClick={() => setShowRules(false)}>我知道了</Button>}>
            <p>请完整讲述故事，至少要能识别出 30 个汉字和 5 秒有效语音。短暂试音、反复问好或循环播放不计分。</p>
            <p>现场录音最长 10 分钟。也可以上传 MP3、WAV 或 M4A 文件，大小不超过 30 MB。</p>
            <p>每位同学只能提交一次。请先试听，确认作品名称和音频无误后再提交。</p>
          </Modal>
        </>
      );
    }

    if (status === "pending" || status === "scoring") {
      return (
        <div className="yh-reveal" style={{ textAlign: "center", padding: "48px 16px" }}>
          <div className="yh-soundwave" style={{ marginBottom: 24 }}>
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
          <Title level={3} className="yh-serif" style={{ margin: "0 0 10px", color: "var(--yh-ink)" }}>
            文件上传完成，系统正在评分
          </Title>
          <Text type="secondary" style={{ fontSize: 14 }}>
            AI 评审正在认真聆听你的故事讲述，评分完成后页面将自动展示成绩与班级排名，请稍候...
          </Text>
        </div>
      );
    }

    if (status === "completed") {
      const sub = data.submission || {};
      return (
        <div className="yh-reveal">
          <div style={{ textAlign: "center", marginBottom: 24 }}>
            <span className="yh-seal yh-seal-solid">评分已完成</span>
            <Title level={3} className="yh-serif" style={{ margin: "12px 0 4px", color: "var(--yh-ink)" }}>
              云美故事讲演成绩单
            </Title>
            <Text type="secondary" style={{ fontSize: 13 }}>
              提交作品：{sub.work_title || sub.original_filename || "-"}
            </Text>
          </div>

          <Row gutter={16} style={{ marginBottom: 18 }}>
            <Col xs={24} sm={12} style={{ marginBottom: 12 }}>
              <div
                style={{
                  background: "linear-gradient(145deg, #047EBF 0%, #269DD9 100%)",
                  color: "#FFFFFF",
                  borderRadius: 14,
                  padding: "24px 20px",
                  textAlign: "center",
                  boxShadow: "0 8px 22px rgba(4, 126, 191, 0.24)"
                }}
              >
                <div style={{ fontSize: 13, color: "rgba(255,255,255,0.85)", marginBottom: 6 }}>综合总分</div>
                <div className="yh-serif" style={{ fontSize: 42, fontWeight: 700, color: "#F8B532", lineHeight: 1.15 }}>
                  {sub.total_score !== null && sub.total_score !== undefined ? Number(sub.total_score).toFixed(2) : "-"}
                  <span style={{ fontSize: 16, marginLeft: 4, color: "rgba(255,253,249,0.75)" }}>分</span>
                </div>
              </div>
            </Col>
            <Col xs={24} sm={12} style={{ marginBottom: 12 }}>
              <div
                style={{
                  background: "#FFF8E8",
                  border: "1.5px solid #F8B532",
                  borderRadius: 14,
                  padding: "24px 20px",
                  textAlign: "center"
                }}
              >
                <div style={{ fontSize: 13, color: "var(--yh-vermilion-dark)", marginBottom: 6 }}>
                  <TrophyOutlined style={{ marginRight: 6 }} />
                  当前班级排名
                </div>
                <div
                  className="yh-serif"
                  style={{ fontSize: 36, fontWeight: 700, color: "var(--yh-vermilion)", lineHeight: 1.2 }}
                >
                  {data.class_rank ? `第 ${data.class_rank} 名` : "-"}
                </div>
                <div style={{ fontSize: 12, color: "var(--yh-text-secondary)", marginTop: 4 }}>
                  已评分 {data.scored_count} / 全班 {data.class_total_count} 人
                </div>
              </div>
            </Col>
          </Row>

          <Row gutter={12}>
            {[
              { label: "发音准确度", value: sub.fyjzd, accent: "var(--yh-ink)" },
              { label: "讲述流利度", value: sub.fylld, accent: "var(--yh-gold)" },
              { label: "综合表达力", value: sub.yydc, accent: "var(--yh-jade)" }
            ].map((item) => (
              <Col span={8} key={item.label}>
                <div className="yh-stat-card" style={{ "--yh-accent": item.accent, textAlign: "center", padding: "14px 10px" }}>
                  <div style={{ fontSize: 12, color: "var(--yh-text-secondary)", marginBottom: 4 }}>{item.label}</div>
                  <div className="yh-serif" style={{ fontSize: 22, fontWeight: 700, color: "var(--yh-ink)" }}>
                    {item.value !== null && item.value !== undefined ? Number(item.value).toFixed(2) : "-"}
                  </div>
                </div>
              </Col>
            ))}
          </Row>
        </div>
      );
    }

    const recordingIssue = data?.submission?.recording_issue;
    return (
      <div className="yh-reveal" style={{ textAlign: "center", padding: "48px 16px" }}>
        <span className="yh-seal" style={{ marginBottom: 14 }}>
          评测提示
        </span>
        <Title level={4} className="yh-serif" style={{ color: "var(--yh-ink)", margin: "8px 0" }}>
          {recordingIssue ? "本次录音未计分" : "系统评分遇到异常"}
        </Title>
        {recordingIssue ? (
          <>
            <p>{recordingIssue}</p>
            <Text type="secondary">请联系班主任或管理员核实后重置提交资格。</Text>
          </>
        ) : (
          <Text type="secondary">请联系班主任或系统管理员在后台核查处理。</Text>
        )}
      </div>
    );
  };

  const editing = !loading && (!data?.status || data.status === "not_submitted");
  return (
    <StoryLayout
      className={`student-studio${editing ? " is-editing" : ""}`}
      identity={
        <div className="student-name">
          <strong>{user?.real_name}<span>（{user?.username}）</span></strong>
          <small>
            {schoolLabel && <span title={schoolLabel}>{schoolLabel}</span>}
            {classLabel}
          </small>
        </div>
      }
      actions={
        <button type="button" className="student-exit" onClick={logout} disabled={recordingBusy || uploading}>
          <LogoutOutlined />退出
        </button>
      }
    >
      <section className="student-sheet" aria-label={editing ? "故事音频提交" : "作品状态"}>
        {renderStage()}
      </section>
    </StoryLayout>
  );
}
