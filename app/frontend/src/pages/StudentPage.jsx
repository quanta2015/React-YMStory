import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Upload,
  Button,
  Typography,
  Spin,
  Row,
  Col,
  Space,
  Alert,
  Progress,
  Segmented,
  Input,
  message
} from "antd";
import {
  AudioOutlined,
  CloudUploadOutlined,
  LogoutOutlined,
  TrophyOutlined,
  FileOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  StopOutlined,
  RedoOutlined,
  SoundOutlined
} from "@ant-design/icons";
import client, { getErrorMessage } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { YunhuiCrest } from "../components/YunhuiBrand";
import { WavRecorder, formatDuration } from "../utils/wavRecorder";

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

  // Upload file state
  const [selectedFile, setSelectedFile] = useState(null);
  const [selectedFileUrl, setSelectedFileUrl] = useState("");

  // Live recording state
  const [recordState, setRecordState] = useState("idle"); // idle | recording | paused | recorded
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [recordedFile, setRecordedFile] = useState(null);
  const [recordedUrl, setRecordedUrl] = useState("");
  const [recordedDuration, setRecordedDuration] = useState(0);
  const [recordError, setRecordError] = useState("");

  // Submitting state
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);

  const recorderRef = useRef(null);
  const timerRef = useRef(null);
  const recordedUrlRef = useRef("");
  const selectedFileUrlRef = useRef("");
  const uploadAudioRef = useRef(null);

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
      if (recorderRef.current) recorderRef.current.cancel();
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
    setMicLevel(0);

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
    setRecordError("");
    clearRecordedAudio();

    const rec = new WavRecorder({
      onLevel: (lvl) => setMicLevel(lvl)
    });
    try {
      await rec.start();
      recorderRef.current = rec;
      setRecordSeconds(0);
      setRecordState("recording");
      startRecordingTimer();
    } catch (err) {
      rec.cancel();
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
    setMicLevel(0);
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
  const isActivelyRecording = recordState === "recording" || recordState === "paused";

  const handleUpload = async () => {
    const trimmedTitle = workTitle.trim();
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
    const seconds = uploadAudioRef.current?.duration;
    if (mode === "upload" && Number.isFinite(seconds) && seconds < MIN_RECORD_SECONDS) {
      message.warning("录音不足 5 秒，请选择完整的故事录音");
      return;
    }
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

  const renderRecorderPanel = () => {
    if (recordState === "idle") {
      return (
        <div className="yh-recorder-box">
          <button
            type="button"
            className="yh-record-fab"
            onClick={handleStartRecording}
            disabled={uploading}
            aria-label="开始录音"
          >
            <AudioOutlined style={{ fontSize: 36 }} />
          </button>
          <div className="yh-serif" style={{ fontSize: 17, fontWeight: 700, color: "var(--yh-ink)", marginTop: 14 }}>
            点击开始录制你的故事
          </div>
          <div style={{ fontSize: 13, color: "var(--yh-text-secondary)", marginTop: 4 }}>
            录完可反复试听或重录，满意后再点击下方提交评分
          </div>
          {recordError && (
            <Alert
              type="error"
              showIcon
              style={{ marginTop: 14, textAlign: "left", borderRadius: 10 }}
              message={recordError}
            />
          )}
        </div>
      );
    }

    if (recordState === "recording" || recordState === "paused") {
      const isPaused = recordState === "paused";
      return (
        <div className="yh-recorder-box yh-recorder-box-active">
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
            <span className={`yh-rec-dot ${isPaused ? "yh-rec-dot-paused" : ""}`} />
            <span style={{ fontSize: 13.5, fontWeight: 600, color: isPaused ? "#D98A00" : "#047EBF" }}>
              {isPaused ? "录音已暂停" : "正在录音，请大声清晰讲故事..."}
            </span>
          </div>

          <div className="yh-rec-timer">{formatDuration(recordSeconds)}</div>

          {/* Live voice level equalizer */}
          <div className="yh-rec-meter" aria-hidden="true">
            {METER_WEIGHTS.map((w, idx) => {
              const scale = isPaused ? 0.16 : Math.max(0.18, Math.min(1, 0.18 + micLevel * w * 1.15));
              return (
                <span
                  key={idx}
                  style={{
                    transform: `scaleY(${scale.toFixed(2)})`,
                    background: idx % 2 === 0 ? "#047EBF" : "#F8B532"
                  }}
                />
              );
            })}
          </div>

          <Space size={12} wrap style={{ justifyContent: "center", marginTop: 18 }}>
            {isPaused ? (
              <Button
                size="large"
                shape="round"
                icon={<PlayCircleOutlined />}
                onClick={handleResumeRecording}
              >
                继续录音
              </Button>
            ) : (
              <Button
                size="large"
                shape="round"
                icon={<PauseCircleOutlined />}
                onClick={handlePauseRecording}
              >
                暂停
              </Button>
            )}
            <Button
              type="primary"
              size="large"
              shape="round"
              icon={<StopOutlined />}
              onClick={handleStopRecording}
              style={{ background: "#F8B532", borderColor: "#E59B14", color: "#FFFFFF", fontWeight: 600 }}
            >
              完成录音
            </Button>
            <Button
              size="large"
              shape="round"
              danger
              icon={<RedoOutlined />}
              onClick={handleCancelRecording}
            >
              重录
            </Button>
          </Space>
        </div>
      );
    }

    // recordState === "recorded"
    return (
      <div className="yh-recorder-box yh-recorder-box-done">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 8,
            width: "100%",
            marginBottom: 12
          }}
        >
          <Space size={8}>
            <SoundOutlined style={{ color: "#047EBF", fontSize: 18 }} />
            <Text strong style={{ color: "var(--yh-ink)", fontSize: 15 }}>
              故事录音已就绪（试听确认）
            </Text>
          </Space>
          <Text type="secondary" style={{ fontSize: 12.5 }}>
            时长 {formatDuration(recordedDuration)} ·{" "}
            {recordedFile ? `${(recordedFile.size / 1024 / 1024).toFixed(2)} MB` : ""}
          </Text>
        </div>

        <audio
          controls
          src={recordedUrl}
          style={{ width: "100%", height: 42, marginBottom: 12 }}
          preload="metadata"
        />

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", gap: 8 }}>
          <Text type="secondary" ellipsis style={{ fontSize: 12 }}>
            {recordedFile?.name}
          </Text>
          <Button
            size="small"
            shape="round"
            icon={<RedoOutlined />}
            onClick={clearRecordedAudio}
            disabled={uploading}
          >
            重新录制
          </Button>
        </div>
      </div>
    );
  };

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
        <div className="yh-reveal">
          <div style={{ textAlign: "center", marginBottom: 18 }}>
            <span className="yh-seal">云美少年讲演台</span>
            <Title level={3} className="yh-serif" style={{ margin: "10px 0 4px", color: "var(--yh-ink)" }}>
              录制或上传你的故事音频
            </Title>
            <Text type="secondary">用真挚的声音讲好每一个云美故事</Text>
          </div>

          <Alert
            type="warning"
            showIcon
            style={{
              marginBottom: 18,
              background: "var(--yh-gold-soft)",
              borderColor: "#89D2F2",
              borderRadius: 10
            }}
            message="每位同学只能提交一次，请先试听完整录音。"
            description="请完整讲述故事，至少要能识别出 30 个汉字和 5 秒有效语音。短暂试音、反复问好或循环播放不计分。"
          />

          <div style={{ marginBottom: 18 }}>
            <label
              htmlFor="yh-work-title-input"
              style={{
                display: "block",
                marginBottom: 6,
                fontSize: 14,
                fontWeight: 600,
                color: "var(--yh-ink)"
              }}
            >
              <span style={{ color: "#ff4d4f", marginRight: 4 }}>*</span>
              作品名称
            </label>
            <Input
              id="yh-work-title-input"
              size="large"
              maxLength={100}
              showCount
              allowClear
              placeholder="请输入你的故事作品名称，例如：《狐假虎威》"
              value={workTitle}
              onChange={(e) => setWorkTitle(e.target.value)}
              disabled={uploading}
            />
          </div>

          <div style={{ display: "flex", justifyContent: "center", marginBottom: 18 }}>
            <Segmented
              size="large"
              value={mode}
              disabled={uploading || isActivelyRecording}
              onChange={(val) => setMode(val)}
              options={[
                {
                  label: (
                    <Space size={6}>
                      <AudioOutlined />
                      <span>现场录音</span>
                    </Space>
                  ),
                  value: "record"
                },
                {
                  label: (
                    <Space size={6}>
                      <CloudUploadOutlined />
                      <span>上传音频文件</span>
                    </Space>
                  ),
                  value: "upload"
                }
              ]}
            />
          </div>

          <div className="yh-audio-panels">
            <section className={`yh-audio-panel ${mode === "record" ? "is-active" : ""}`}>
              <h3>现场录音</h3>
              <div {...(mode !== "record" ? { inert: "" } : {})} aria-disabled={mode !== "record"}>
                {renderRecorderPanel()}
              </div>
              {mode !== "record" && <p className="yh-audio-mode-hint">点击上方“现场录音”启用</p>}
            </section>
            <section className={`yh-audio-panel ${mode === "upload" ? "is-active" : ""}`}>
              <h3>上传音频文件</h3>
              <div {...(mode !== "upload" ? { inert: "" } : {})} aria-disabled={mode !== "upload"}>
              <div className="yh-dragger">
                <Dragger
                  accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/mp4,audio/x-m4a"
                  maxCount={1}
                  beforeUpload={handleBeforeUpload}
                  onRemove={clearSelectedFile}
                  fileList={selectedFile ? [selectedFile] : []}
                  disabled={uploading || mode !== "upload"}
                >
                  <div style={{ marginBottom: 10 }}>
                    <CloudUploadOutlined style={{ fontSize: 38, color: "var(--yh-vermilion)" }} />
                  </div>
                  <p
                    className="yh-serif"
                    style={{ fontSize: 16, fontWeight: 600, color: "var(--yh-ink)", margin: "0 0 6px" }}
                  >
                    点击选择或将故事音频拖拽到这里
                  </p>
                  <p style={{ fontSize: 13, color: "var(--yh-text-secondary)", margin: 0 }}>
                    支持 MP3、WAV、M4A 格式，单个文件不超过 30 MB
                  </p>
                </Dragger>
              </div>

              {selectedFile && (
                <div
                  style={{
                    marginTop: 14,
                    padding: "12px 14px",
                    background: "#F3FAFE",
                    borderRadius: 12,
                    border: "1.5px solid #89D2F2",
                    fontSize: 13
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: selectedFileUrl ? 10 : 0
                    }}
                  >
                    <Space style={{ minWidth: 0, flex: 1 }}>
                      <FileOutlined style={{ color: "var(--yh-vermilion)", flexShrink: 0 }} />
                      <Text strong ellipsis style={{ maxWidth: "100%" }}>
                        {selectedFile.name}
                      </Text>
                    </Space>
                    <Text type="secondary" style={{ flexShrink: 0, marginLeft: 8 }}>
                      {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
                    </Text>
                  </div>
                  {selectedFileUrl && (
                    <audio ref={uploadAudioRef} controls src={selectedFileUrl} style={{ width: "100%", height: 40 }} preload="metadata" />
                  )}
                </div>
              )}
              </div>
              {mode !== "upload" && <p className="yh-audio-mode-hint">点击上方“上传音频文件”启用</p>}
            </section>
          </div>

          {uploading && (
            <div style={{ marginTop: 14 }}>
              <Progress percent={uploadPercent} strokeColor="#047EBF" status="active" />
            </div>
          )}

          <div style={{ marginTop: 24, textAlign: "center" }}>
            <Button
              type="primary"
              size="large"
              className="yh-student-submit-btn"
              onClick={handleUpload}
              loading={uploading}
              disabled={!activeFile || !workTitle.trim() || isActivelyRecording}
              style={{
                minWidth: 220,
                height: 48,
                fontSize: 16,
                letterSpacing: "0.08em",
                boxShadow:
                  activeFile && workTitle.trim() && !isActivelyRecording
                    ? "0 6px 18px rgba(4, 126, 191, 0.28)"
                    : "none"
              }}
            >
              确认提交故事音频
            </Button>
          </div>
        </div>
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

  return (
    <div className="yh-paper-bg" style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      {/* Refined top masthead */}
      <header
        className="yh-student-header"
        style={{
          background: "linear-gradient(90deg, #047EBF 0%, #269DD9 100%)",
          color: "#FFFDF9",
          padding: "14px 24px",
          borderBottom: "2px solid var(--yh-gold)"
        }}
      >
        <div
          style={{
            maxWidth: 760,
            margin: "0 auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12
          }}
        >
          <Space align="center" size={12}>
            <YunhuiCrest size={36} light />
            <div>
              <div className="yh-serif" style={{ fontSize: 16, fontWeight: 700, letterSpacing: "0.06em" }}>
                云会小学 · 云美故事
              </div>
              <div style={{ fontSize: 12, color: "rgba(255,253,249,0.85)" }}>
                {user?.real_name}（{user?.username}）
                {schoolLabel ? ` · ${schoolLabel}` : ""}
                {classLabel ? ` · ${classLabel}` : ""}
              </div>
            </div>
          </Space>
          <Button
            size="small"
            ghost
            icon={<LogoutOutlined />}
            onClick={logout}
            style={{ borderColor: "rgba(255,253,249,0.35)", color: "#FFFDF9" }}
          >
            退出
          </Button>
        </div>
      </header>

      {/* Main centered stage */}
      <main className="yh-student-main" style={{ flex: 1, padding: "36px 16px 48px" }}>
        <div className="yh-card yh-student-card" style={{ maxWidth: 1000, margin: "0 auto", padding: "32px 28px" }}>
          {renderStage()}
        </div>
      </main>

      <footer
        style={{
          textAlign: "center",
          padding: "14px 16px 22px",
          fontSize: 12,
          color: "var(--yh-text-secondary)",
          letterSpacing: "0.06em"
        }}
      >
        杭州市余杭区云会小学 · 求真 · 向善 · 至美
      </footer>
    </div>
  );
}
