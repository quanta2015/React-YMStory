import React, { useCallback, useEffect, useState } from "react";
import { Card, Row, Col, Upload, Button, Table, Alert, Space, Tag, Typography, Modal, message } from "antd";
import { UploadOutlined, DownloadOutlined, ExclamationCircleOutlined } from "@ant-design/icons";
import client, { downloadFile, getErrorMessage } from "../api/client";
import useViewportPageSize from "../hooks/useViewportPageSize";

const { Text } = Typography;

export default function AdminImportPage() {
  const [classes, setClasses] = useState([]);
  const [loadingClasses, setLoadingClasses] = useState(true);
  const [uploadingType, setUploadingType] = useState("");
  const [lastReport, setLastReport] = useState(null);
  const [errorModalOpen, setErrorModalOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  const { containerRef, pageSize } = useViewportPageSize({
    rowHeight: 46,
    headerHeight: 42,
    paginationHeight: 52,
    minRows: 3,
    fallback: 8
  });

  const loadClasses = useCallback(async () => {
    setLoadingClasses(true);
    try {
      const res = await client.get("/admin/classes");
      setClasses(res.data.classes || []);
    } catch (err) {
      message.error(getErrorMessage(err, "加载班级关联列表失败"));
    } finally {
      setLoadingClasses(false);
    }
  }, []);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  const handleExcelUpload = (type) => async ({ file }) => {
    const formData = new FormData();
    formData.append("file", file);
    setUploadingType(type);
    try {
      const res = await client.post(`/admin/import/${type}`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 300000
      });
      setLastReport({ type, ...res.data });
      setCurrentPage(1);
      message.success(`导入完成：新增 ${res.data.inserted} 条，更新 ${res.data.updated} 条，失败 ${res.data.failed} 条`);
      await loadClasses();
    } catch (err) {
      message.error(getErrorMessage(err, "导入失败"));
    } finally {
      setUploadingType("");
    }
  };

  const handleExportCredentials = async () => {
    if (!lastReport?.generatedAccounts?.length) return;
    try {
      const res = await client.post(
        "/admin/import/export-credentials",
        { accounts: lastReport.generatedAccounts },
        { responseType: "blob" }
      );
      const url = URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = "本次导入账号密码表.xlsx";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      message.error(getErrorMessage(err, "导出账号密码表失败"));
    }
  };

  return (
    <div className="yh-viewport-page" style={{ gap: 14 }}>
      <Row gutter={14} style={{ flexShrink: 0 }}>
        <Col xs={24} md={12}>
          <Card
            size="small"
            className="yh-card yh-reveal"
            title={<span className="yh-serif" style={{ color: "var(--yh-ink)" }}>1. 导入学生名单（Excel）</span>}
            extra={
              <Button
                size="small"
                icon={<DownloadOutlined />}
                onClick={() => downloadFile("/admin/templates/students", {}, "学生导入模板.xlsx")}
              >
                下载学生模板
              </Button>
            }
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
              <Text type="secondary" style={{ fontSize: 12, lineHeight: 1.6 }}>
                含学校名称(选填)、年级、班级、姓名、用户名/学号、密码(留空默认 123456)、性别。
              </Text>
              <Upload accept=".xlsx,.xls" showUploadList={false} customRequest={handleExcelUpload("students")}>
                <Button type="primary" icon={<UploadOutlined />} loading={uploadingType === "students"}>
                  上传学生表
                </Button>
              </Upload>
            </div>
          </Card>
        </Col>

        <Col xs={24} md={12}>
          <Card
            size="small"
            className="yh-card yh-reveal yh-delay-1"
            title={<span className="yh-serif" style={{ color: "var(--yh-ink)" }}>2. 导入班主任名单（Excel）</span>}
            extra={
              <Button
                size="small"
                icon={<DownloadOutlined />}
                onClick={() => downloadFile("/admin/templates/teachers", {}, "教师导入模板.xlsx")}
              >
                下载教师模板
              </Button>
            }
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
              <Text type="secondary" style={{ fontSize: 12, lineHeight: 1.6 }}>
                含学校名称(选填)、姓名、用户名/工号、密码、管理班级（如 3-1 或 三年级一班，多班用顿号分隔）。
              </Text>
              <Upload accept=".xlsx,.xls" showUploadList={false} customRequest={handleExcelUpload("teachers")}>
                <Button type="primary" icon={<UploadOutlined />} loading={uploadingType === "teachers"}>
                  上传教师表
                </Button>
              </Upload>
            </div>
          </Card>
        </Col>
      </Row>

      {lastReport && (
        <div style={{ flexShrink: 0 }}>
          <Alert
            type={lastReport.failed > 0 ? "warning" : "success"}
            showIcon
            closable
            onClose={() => setLastReport(null)}
            message={
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                <span>
                  最近一次导入（{lastReport.type === "students" ? "学生" : "教师"}）：新增{" "}
                  <strong>{lastReport.inserted}</strong> 条 · 更新 <strong>{lastReport.updated}</strong> 条 · 失败{" "}
                  <strong>{lastReport.failed}</strong> 条
                </span>
                <Space size={8}>
                  {lastReport.errors?.length > 0 && (
                    <Button
                      size="small"
                      icon={<ExclamationCircleOutlined />}
                      onClick={() => setErrorModalOpen(true)}
                    >
                      查看失败明细（{lastReport.errors.length}）
                    </Button>
                  )}
                  {lastReport.generatedAccounts?.length > 0 && (
                    <Button type="primary" size="small" icon={<DownloadOutlined />} onClick={handleExportCredentials}>
                      导出初始密码表（{lastReport.generatedAccounts.length}人）
                    </Button>
                  )}
                </Space>
              </div>
            }
          />
        </div>
      )}

      <Card
        size="small"
        className="yh-card yh-viewport-card yh-reveal yh-delay-2"
        title={<span className="yh-serif" style={{ color: "var(--yh-ink)" }}>班级 — 班主任 — 学生关联一览</span>}
        styles={{
          body: { padding: "12px 16px 8px" }
        }}
      >
        <div ref={containerRef} className="yh-viewport-table">
          <Table
            size="small"
            rowKey="id"
            loading={loadingClasses}
            dataSource={classes}
            scroll={{ x: 760 }}
            pagination={{
              current: currentPage,
              pageSize,
              showSizeChanger: false,
              showTotal: (t) => `共 ${t} 个班级`,
              onChange: (p) => setCurrentPage(p)
            }}
            columns={[
              { title: "学校", dataIndex: "school_name", width: 160, ellipsis: true },
              { title: "班级", dataIndex: "class_name", width: 130 },
              { title: "班级代码", dataIndex: "class_key", width: 95 },
              {
                title: "关联班主任",
                dataIndex: "teachers",
                ellipsis: true,
                render: (teachers) =>
                  teachers?.length ? (
                    teachers.map((t) => (
                      <Tag color="volcano" key={t.id}>
                        {t.real_name}（{t.username}）
                      </Tag>
                    ))
                  ) : (
                    <Text type="secondary">未分配</Text>
                  )
              },
              { title: "学生人数", dataIndex: "student_count", width: 95 },
              { title: "已提交", dataIndex: "submitted_count", width: 85 },
              { title: "已评分", dataIndex: "scored_count", width: 85 }
            ]}
          />
        </div>
      </Card>

      <Modal
        open={errorModalOpen}
        onCancel={() => setErrorModalOpen(false)}
        footer={null}
        width="min(620px, 94vw)"
        title={`导入失败明细（共 ${lastReport?.errors?.length || 0} 条）`}
      >
        <Table
          size="small"
          rowKey={(r, i) => `${r.row}-${i}`}
          pagination={{ pageSize: 8, showSizeChanger: false }}
          dataSource={lastReport?.errors || []}
          columns={[
            { title: "Excel 行号", dataIndex: "row", width: 100 },
            { title: "用户名", dataIndex: "username", width: 150 },
            { title: "失败原因", dataIndex: "reason" }
          ]}
        />
      </Modal>
    </div>
  );
}
