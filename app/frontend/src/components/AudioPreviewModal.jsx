import React, { useEffect, useState } from "react";
import { Modal, Descriptions, Typography, Empty, Spin, Alert } from "antd";
import client, { getErrorMessage } from "../api/client";

const { Paragraph } = Typography;

export default function AudioPreviewModal({ record, open, onClose }) {
  const [audioUrl, setAudioUrl] = useState("");
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [audioError, setAudioError] = useState("");

  useEffect(() => {
    if (!open || !record?.submission_id) {
      setAudioUrl("");
      setAudioError("");
      return undefined;
    }
    let active = true;
    setLoadingAudio(true);
    setAudioError("");

    // Request a short-lived (5 min) single-submission ticket so <audio> streams natively via HTTP Range
    client
      .post(`/audio/${record.submission_id}/ticket`)
      .then((res) => {
        if (!active) return;
        const ticket = res.data?.ticket;
        if (!ticket) {
          setAudioError("获取音频播放凭证失败");
          return;
        }
        setAudioUrl(`/api/audio/${record.submission_id}?ticket=${encodeURIComponent(ticket)}`);
      })
      .catch((err) => {
        if (!active) return;
        setAudioError(getErrorMessage(err, "加载音频失败"));
      })
      .finally(() => {
        if (active) setLoadingAudio(false);
      });

    return () => {
      active = false;
    };
  }, [open, record?.submission_id]);

  if (!record || !record.submission_id) return null;

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width="min(680px, 94vw)"
      destroyOnHidden
      title={
        <span className="yh-serif" style={{ color: "var(--yh-ink)" }}>
          云美故事试听与识别详情 — {record.real_name}（{record.username}）
        </span>
      }
    >
      <div style={{ marginBottom: 16 }}>
        {loadingAudio ? (
          <Spin tip="正在准备音频流..." />
        ) : audioError ? (
          <Alert type="error" showIcon message={audioError} />
        ) : audioUrl ? (
          <audio
            controls
            preload="metadata"
            src={audioUrl}
            style={{ width: "100%" }}
            onError={() => setAudioError("音频播放失败或浏览器不支持该音频编码")}
          >
            当前浏览器不支持音频播放
          </audio>
        ) : null}
      </div>

      <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }} style={{ marginBottom: 16 }}>
        <Descriptions.Item label="作品名称" span={2}>
          {record.work_title || "-"}
        </Descriptions.Item>
        <Descriptions.Item label="原始文件名">{record.original_filename || "-"}</Descriptions.Item>
        <Descriptions.Item label="总分">
          {record.total_score !== null && record.total_score !== undefined ? (
            <span className="yh-serif" style={{ fontWeight: 700, color: "var(--yh-vermilion)" }}>
              {Number(record.total_score).toFixed(2)} 分
            </span>
          ) : (
            "-"
          )}
        </Descriptions.Item>
        <Descriptions.Item label="发音准确度">{record.fyjzd ?? "-"}</Descriptions.Item>
        <Descriptions.Item label="流利度">{record.fylld ?? "-"}</Descriptions.Item>
        <Descriptions.Item label="综合表达">{record.yydc ?? "-"}</Descriptions.Item>
        <Descriptions.Item label="班级排名">
          {record.class_rank ? `第 ${record.class_rank} 名` : "-"}
        </Descriptions.Item>
      </Descriptions>

      <div>
        <Typography.Text strong>AI 识别文本：</Typography.Text>
        {record.transcript ? (
          <Paragraph
            style={{
              marginTop: 8,
              padding: 12,
              background: "#fafafa",
              border: "1px solid #f0f0f0",
              borderRadius: 6,
              maxHeight: 240,
              overflowY: "auto",
              whiteSpace: "pre-wrap"
            }}
          >
            {record.transcript}
          </Paragraph>
        ) : (
          <Empty description="暂无识别文本" image={Empty.PRESENTED_IMAGE_SIMPLE} />
        )}
      </div>
    </Modal>
  );
}
