import React, { useCallback, useEffect, useState } from "react";
import { Layout, Card, Table, Button, Select, Space, Row, Col, Tag, Typography, Popconfirm, Tooltip, message } from "antd";
import { DownloadOutlined, SoundOutlined, ReloadOutlined, LogoutOutlined, KeyOutlined, RedoOutlined } from "@ant-design/icons";
import client, { downloadFile, getErrorMessage } from "../api/client";
import { useAuth } from "../context/AuthContext";
import AudioPreviewModal from "../components/AudioPreviewModal";
import ChangePasswordModal from "../components/ChangePasswordModal";
import { YunhuiCrest } from "../components/YunhuiBrand";

const { Content } = Layout;
const { Title, Text } = Typography;

const STATUS_TAG = {
  not_submitted: <Tag>未提交</Tag>,
  pending: <Tag color="processing">排队评分中</Tag>,
  scoring: <Tag color="processing">系统评分中</Tag>,
  completed: <Tag color="success">已评分</Tag>,
  failed: <Tag color="error">评分失败</Tag>
};

function renderRankPill(rank) {
  if (!rank) return <Text type="secondary">-</Text>;
  const cls = rank === 1 ? "yh-rank-1" : rank === 2 ? "yh-rank-2" : rank === 3 ? "yh-rank-3" : "yh-rank-other";
  return <span className={`yh-rank-pill ${cls}`}>第 {rank} 名</span>;
}

export default function TeacherPage() {
  const { user, logout } = useAuth();
  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState([]);
  const [selectedClassId, setSelectedClassId] = useState(undefined);
  const [classInfo, setClassInfo] = useState(null);
  const [summary, setSummary] = useState({});
  const [rows, setRows] = useState([]);
  const [exporting, setExporting] = useState(false);
  const [previewRecord, setPreviewRecord] = useState(null);
  const [pwdOpen, setPwdOpen] = useState(false);

  const loadScores = useCallback(async (classId) => {
    setLoading(true);
    try {
      const res = await client.get("/teacher/scores", {
        params: classId ? { classId } : {}
      });
      setClasses(res.data.classes || []);
      setClassInfo(res.data.classInfo || null);
      setSummary(res.data.summary || {});
      setRows(res.data.rows || []);
      if (!classId && res.data.classInfo) {
        setSelectedClassId(res.data.classInfo.id);
      }
    } catch (err) {
      message.error(getErrorMessage(err, "加载班级成绩失败"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadScores(selectedClassId);
  }, [selectedClassId, loadScores]);

  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadFile(
        "/teacher/scores/export",
        selectedClassId ? { classId: selectedClassId } : {},
        "本班故事评分排名.xlsx"
      );
      message.success("本班成绩与排名导出成功");
    } catch (err) {
      message.error(getErrorMessage(err, "导出失败"));
    } finally {
      setExporting(false);
    }
  };

  const handleResetSubmission = async (submissionId) => {
    try {
      const res = await client.delete(`/teacher/submissions/${submissionId}`);
      message.success(res.data.message || "已重置该学生提交资格，学生可重新上传");
      await loadScores(selectedClassId);
    } catch (err) {
      message.error(getErrorMessage(err, "重置提交资格失败"));
    }
  };

  const columns = [
    {
      title: "班级排名",
      dataIndex: "class_rank",
      width: 105,
      render: renderRankPill
    },
    { title: "姓名", dataIndex: "real_name", width: 110, render: (v) => <strong>{v}</strong> },
    { title: "用户名", dataIndex: "username", width: 140 },
    {
      title: "作品名称",
      dataIndex: "work_title",
      width: 170,
      ellipsis: true,
      render: (v) => v || <Text type="secondary">-</Text>
    },
    {
      title: "状态",
      dataIndex: "status",
      width: 115,
      render: (st, r) =>
        st === "failed" && r.error_message ? (
          <Tooltip title={r.error_message}>{STATUS_TAG[st]}</Tooltip>
        ) : (
          STATUS_TAG[st] || st
        )
    },
    {
      title: "总分",
      dataIndex: "total_score",
      width: 95,
      render: (v) =>
        v !== null && v !== undefined ? (
          <span className="yh-serif" style={{ fontWeight: 700, fontSize: 15, color: "var(--yh-vermilion)" }}>
            {Number(v).toFixed(2)}
          </span>
        ) : (
          "-"
        )
    },
    {
      title: "发音准确度",
      dataIndex: "fyjzd",
      width: 105,
      render: (v) => (v !== null && v !== undefined ? Number(v).toFixed(2) : "-")
    },
    {
      title: "流利度",
      dataIndex: "fylld",
      width: 90,
      render: (v) => (v !== null && v !== undefined ? Number(v).toFixed(2) : "-")
    },
    {
      title: "综合表达",
      dataIndex: "yydc",
      width: 95,
      render: (v) => (v !== null && v !== undefined ? Number(v).toFixed(2) : "-")
    },
    {
      title: "提交时间",
      dataIndex: "submitted_at",
      width: 170,
      render: (v) => (v ? new Date(v).toLocaleString("zh-CN") : "-")
    },
    {
      title: "操作",
      width: 195,
      render: (_, record) =>
        record.submission_id ? (
          <Space size={4}>
            <Button type="link" size="small" icon={<SoundOutlined />} onClick={() => setPreviewRecord(record)}>
              试听/文本
            </Button>
            <Popconfirm
              title="确定允许该学生重新上传？"
              description="将删除当前录音与成绩，学生可重新录音或上传一次。"
              okText="确定"
              cancelText="取消"
              onConfirm={() => handleResetSubmission(record.submission_id)}
              disabled={record.status === "scoring"}
            >
              <Button
                type="link"
                size="small"
                danger
                icon={<RedoOutlined />}
                disabled={record.status === "scoring"}
              >
                允许重传
              </Button>
            </Popconfirm>
          </Space>
        ) : (
          <Text type="secondary">-</Text>
        )
    }
  ];

  const kpis = [
    { label: "本班学生总数", value: summary.totalStudents ?? 0, unit: "人", accent: "var(--yh-ink)" },
    {
      label: "已评 / 未提交",
      value: `${summary.scoredCount ?? 0} / ${summary.unsubmittedCount ?? 0}`,
      unit: "人",
      accent: "var(--yh-jade)"
    },
    {
      label: "班级平均分",
      value: summary.avgScore !== null && summary.avgScore !== undefined ? Number(summary.avgScore).toFixed(2) : "-",
      unit: summary.avgScore !== null && summary.avgScore !== undefined ? "分" : "",
      accent: "var(--yh-gold)"
    },
    {
      label: "班级最高分",
      value: summary.maxScore !== null && summary.maxScore !== undefined ? Number(summary.maxScore).toFixed(2) : "-",
      unit: summary.maxScore !== null && summary.maxScore !== undefined ? "分" : "",
      accent: "var(--yh-vermilion)"
    }
  ];

  return (
    <Layout className="yh-paper-bg" style={{ minHeight: "100vh" }}>
      <header
        style={{
          background: "linear-gradient(90deg, #047EBF 0%, #269DD9 100%)",
          color: "#FFFDF9",
          padding: "14px 28px",
          borderBottom: "2px solid var(--yh-gold)"
        }}
      >
        <div
          style={{
            maxWidth: 1280,
            margin: "0 auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12
          }}
        >
          <Space align="center" size={14}>
            <YunhuiCrest size={40} light />
            <div>
              <div className="yh-serif" style={{ fontSize: 18, fontWeight: 700, letterSpacing: "0.06em" }}>
                云会小学 · 班主任成绩工作台
              </div>
              <div style={{ fontSize: 12, color: "rgba(255,253,249,0.72)" }}>
                {classInfo ? `${classInfo.school_name} · ${classInfo.class_name}` : "有故事的学校 · 有温度的教育"}
              </div>
            </div>
          </Space>

          <Space>
            <span style={{ fontSize: 13, color: "rgba(255,253,249,0.85)" }}>
              {user?.real_name}（{user?.username}）
            </span>
            <Button
              size="small"
              ghost
              icon={<KeyOutlined />}
              onClick={() => setPwdOpen(true)}
              style={{ borderColor: "rgba(255,253,249,0.35)", color: "#FFFDF9" }}
            >
              改密
            </Button>
            <Button
              size="small"
              ghost
              icon={<LogoutOutlined />}
              onClick={logout}
              style={{ borderColor: "rgba(255,253,249,0.35)", color: "#FFFDF9" }}
            >
              退出
            </Button>
          </Space>
        </div>
      </header>

      <Content style={{ padding: "24px 20px 40px", maxWidth: 1280, width: "100%", margin: "0 auto" }}>
        <Row gutter={16} style={{ marginBottom: 20 }}>
          {kpis.map((item, idx) => (
            <Col xs={12} sm={6} key={item.label} className={`yh-reveal yh-delay-${idx % 3}`} style={{ marginBottom: 12 }}>
              <div className="yh-stat-card" style={{ "--yh-accent": item.accent }}>
                <div style={{ fontSize: 12, color: "var(--yh-text-secondary)", marginBottom: 6 }}>{item.label}</div>
                <div className="yh-serif" style={{ fontSize: 26, fontWeight: 700, color: "var(--yh-ink)" }}>
                  {item.value}
                  {item.unit && (
                    <span style={{ fontSize: 13, fontWeight: 400, marginLeft: 4, color: "var(--yh-text-secondary)" }}>
                      {item.unit}
                    </span>
                  )}
                </div>
              </div>
            </Col>
          ))}
        </Row>

        <Card
          className="yh-card yh-reveal yh-delay-1"
          title={
            <Space>
              <Title level={5} className="yh-serif" style={{ margin: 0, color: "var(--yh-ink)" }}>
                本班学生成绩及全班排名
              </Title>
              {classInfo && <span className="yh-seal">{classInfo.class_name}</span>}
            </Space>
          }
          extra={
            <Space wrap>
              {classes.length > 1 && (
                <Select
                  style={{ width: 210 }}
                  value={selectedClassId}
                  onChange={(val) => setSelectedClassId(val)}
                  options={classes.map((c) => ({
                    value: c.id,
                    label: `${c.school_name} - ${c.class_name}`
                  }))}
                />
              )}
              <Button icon={<ReloadOutlined />} onClick={() => loadScores(selectedClassId)}>
                刷新
              </Button>
              <Button type="primary" icon={<DownloadOutlined />} loading={exporting} onClick={handleExport}>
                导出本班成绩 Excel
              </Button>
            </Space>
          }
        >
          <Table
            rowKey="student_id"
            loading={loading}
            columns={columns}
            dataSource={rows}
            pagination={{ pageSize: 50, showTotal: (t) => `共 ${t} 名学生` }}
            scroll={{ x: 1260 }}
          />
        </Card>
      </Content>

      <AudioPreviewModal
        record={previewRecord}
        open={Boolean(previewRecord)}
        onClose={() => setPreviewRecord(null)}
      />
      <ChangePasswordModal open={pwdOpen} onClose={() => setPwdOpen(false)} />
    </Layout>
  );
}
