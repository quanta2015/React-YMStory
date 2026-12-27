import React, { useCallback, useEffect, useState } from "react";
import { Card, Table, Space, Input, Select, Button, Tag, Switch, Modal, Form, message } from "antd";
import { SearchOutlined, KeyOutlined, DeleteOutlined } from "@ant-design/icons";
import client, { getErrorMessage } from "../api/client";
import useViewportPageSize from "../hooks/useViewportPageSize";

const ROLE_TAG = {
  admin: <Tag color="volcano">系统管理员</Tag>,
  teacher: <Tag color="gold">班主任</Tag>,
  student: <Tag color="green">学生</Tag>
};

export default function AdminUsersPage() {
  const [teacherTarget,setTeacherTarget] = useState(null);
  const [teacherConfirmation,setTeacherConfirmation] = useState("");
  const [teacherDeleting,setTeacherDeleting] = useState(false);
  const removeTeacher = async () => {
    setTeacherDeleting(true);
    try {
      await client.delete(`/admin/teachers/${teacherTarget.id}`,{data:{confirmation:teacherConfirmation}});
      message.success("教师账号已删除，班级和学生成绩保留");
      setTeacherTarget(null);
      setPage(1);
      await loadUsers(1,pageSize);
    } catch(error) { message.error(getErrorMessage(error,"删除教师失败")); }
    finally { setTeacherDeleting(false); }
  };
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [classes, setClasses] = useState([]);
  const [deleteScope, setDeleteScope] = useState({});
  const [deletePreview, setDeletePreview] = useState(null);
  const [confirmation, setConfirmation] = useState("");
  const [deleting, setDeleting] = useState(false);
  const setScope = (value) => {
    setDeleteScope(value);
    setDeletePreview(null);
    setConfirmation("");
  };
  const openDelete = async () => {
    try {
      const res = await client.get("/admin/classes");
      setClasses(res.data.classes || []);
      setScope({});
      setDeleteOpen(true);
    } catch (err) { message.error(getErrorMessage(err)); }
  };
  const handleDelete = async () => {
    setDeleting(true);
    try {
      if (!deletePreview) {
        const res = await client.post("/admin/users/bulk-delete/preview", deleteScope);
        setDeletePreview(res.data);
      } else {
        const res = await client.post("/admin/users/bulk-delete", {
          ...deleteScope, fingerprint: deletePreview.fingerprint, confirmation
        });
        message.success(`已删除 ${res.data.deleted} 位学生及其关联成绩`);
        setDeleteOpen(false);
        setPage(1);
        await loadUsers(1, pageSize);
      }
    } catch (err) {
      message.error(getErrorMessage(err));
      setDeletePreview(null);
      setConfirmation("");
    } finally { setDeleting(false); }
  };
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [role, setRole] = useState("all");
  const [keyword, setKeyword] = useState("");
  const [resetTarget, setResetTarget] = useState(null);
  const [resetForm] = Form.useForm();
  const [savingPwd, setSavingPwd] = useState(false);

  const { containerRef, pageSize } = useViewportPageSize({
    rowHeight: 46,
    headerHeight: 42,
    paginationHeight: 52,
    minRows: 3,
    fallback: 10
  });

  const loadUsers = useCallback(
    async (p = page, ps = pageSize, nextRole = role) => {
      setLoading(true);
      try {
        const res = await client.get("/admin/users", {
          params: { role: nextRole, keyword: keyword.trim() || undefined, page: p, pageSize: ps }
        });
        setRows(res.data.rows || []);
        setTotal(res.data.total || 0);
      } catch (err) {
        message.error(getErrorMessage(err, "加载账号列表失败"));
      } finally {
        setLoading(false);
      }
    },
    [role, keyword, page, pageSize]
  );

  useEffect(() => {
    setPage(1);
    loadUsers(1, pageSize, role);
  }, [pageSize]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleToggleStatus = async (record, enabled) => {
    try {
      await client.patch(`/admin/users/${record.id}/status`, { status: enabled ? 0 : 1 });
      message.success(enabled ? "账号已启用" : "账号已禁用");
      await loadUsers(page, pageSize);
    } catch (err) {
      message.error(getErrorMessage(err, "更新状态失败"));
    }
  };

  const handleResetPassword = async () => {
    try {
      const vals = await resetForm.validateFields();
      setSavingPwd(true);
      await client.post(`/admin/users/${resetTarget.id}/reset-password`, {
        newPassword: vals.newPassword
      });
      message.success("密码已重置");
      setResetTarget(null);
      resetForm.resetFields();
    } catch (err) {
      if (err?.errorFields) return;
      message.error(getErrorMessage(err, "重置密码失败"));
    } finally {
      setSavingPwd(false);
    }
  };

  const columns = [
    { title: "角色", dataIndex: "role", width: 110, render: (r) => ROLE_TAG[r] || r },
    { title: "姓名", dataIndex: "real_name", width: 110 },
    { title: "用户名", dataIndex: "username", width: 150 },
    { title: "学校", dataIndex: "school_name", width: 150, ellipsis: true },
    {
      title: "年级 / 班级",
      width: 170,
      ellipsis: true,
      render: (_, r) => {
        if (r.role === "student") return `${r.grade}年级${r.class_no}班`;
        if (r.role === "teacher") {
          const list = Array.isArray(r.classes) ? r.classes : [];
          return list.join("、") || "-";
        }
        return "-";
      }
    },
    {
      title: "启用状态",
      dataIndex: "status",
      width: 110,
      render: (st, record) => (
        <Switch
          size="small"
          checked={Number(st) === 0}
          checkedChildren="正常"
          unCheckedChildren="禁用"
          onChange={(checked) => handleToggleStatus(record, checked)}
        />
      )
    },
    {
      title: "操作",
      width: 190,
      render: (_, record) => (
        <Space size={0}><Button type="link" size="small" icon={<KeyOutlined />} onClick={() => setResetTarget(record)}>
          重置密码
        </Button>
        {record.role==="teacher" && <Button type="link" size="small" danger icon={<DeleteOutlined />}
          onClick={()=>{setTeacherTarget(record);setTeacherConfirmation("");}}>删除教师</Button>}
        </Space>
      )
    }
  ];

  return (
    <Card
      size="small"
      className="yh-card yh-viewport-card yh-reveal"
      styles={{
        body: { padding: "12px 16px 8px" }
      }}
      title={<span className="yh-serif" style={{ color: "var(--yh-ink)" }}>账号管理（共 {total} 人）</span>}
      extra={
        <Space size={8} wrap>
          <Button size="small" danger onClick={openDelete}>按年级 / 班级批量删除学生</Button>
          <Select
            size="small"
            value={role}
            style={{ width: 120 }}
            onChange={(v) => {
              setRole(v);
              setPage(1);
              loadUsers(1, pageSize, v);
            }}
            options={[
              { value: "all", label: "全部角色" },
              { value: "student", label: "学生" },
              { value: "teacher", label: "班主任" },
              { value: "admin", label: "管理员" }
            ]}
          />
          <Input
            size="small"
            allowClear
            placeholder="姓名或用户名"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onPressEnter={() => {
              setPage(1);
              loadUsers(1, pageSize);
            }}
            style={{ width: 170 }}
          />
          <Button
            size="small"
            type="primary"
            icon={<SearchOutlined />}
            onClick={() => {
              setPage(1);
              loadUsers(1, pageSize);
            }}
          >
            查询
          </Button>
        </Space>
      }
    >
      <div ref={containerRef} className="yh-viewport-table">
        <Table
          size="small"
          rowKey="id"
          loading={loading}
          columns={columns}
          dataSource={rows}
          scroll={{ x: 860 }}
          pagination={{
            current: page,
            pageSize,
            total,
            showSizeChanger: false,
            showTotal: (t) => `共 ${t} 人`,
            onChange: (p) => {
              setPage(p);
              loadUsers(p, pageSize);
            }
          }}
        />
      </div>

      <Modal open={Boolean(teacherTarget)} title="删除教师账号" okText="确认删除" confirmLoading={teacherDeleting}
        onOk={removeTeacher} onCancel={()=>{if(!teacherDeleting)setTeacherTarget(null);}}
        okButtonProps={{danger:true,disabled:teacherConfirmation!==teacherTarget?.username}}>
        <p>即将删除 {teacherTarget?.real_name}（{teacherTarget?.username}）的教师账号及任教关系。班级、学生、录音和成绩保留。删除后该教师无法继续登录，此操作无法撤销。</p>
        <Input aria-label="确认教师用户名" placeholder="输入该教师的用户名确认" value={teacherConfirmation}
          disabled={teacherDeleting} onChange={e=>setTeacherConfirmation(e.target.value)} />
      </Modal>
      <Modal
        open={deleteOpen}
        title="批量删除学生账号"
        onCancel={() => { if (!deleting) setDeleteOpen(false); }}
        onOk={handleDelete}
        confirmLoading={deleting}
        okText={deletePreview ? "确认删除" : "预览删除范围"}
        okButtonProps={{ danger: true, disabled: !deleteScope.schoolId || !deleteScope.grade ||
          (deletePreview && (!deletePreview.count || confirmation !== String(deletePreview.count))) }}
      >
        <p>删除范围包含禁用的学生账号及关联作品、成绩。班主任和管理员账号保留。此操作不可撤销，服务器上的原音频文件保留。</p>
        <Space direction="vertical" style={{width:"100%"}}>
          <Select placeholder="选择学校" style={{width:"100%"}} value={deleteScope.schoolId}
            disabled={deleting}
            options={[...new Map(classes.map(c => [c.school_id, {value:c.school_id,label:c.school_name}])).values()]}
            onChange={schoolId => setScope({schoolId})} />
          <Select placeholder="选择年级" style={{width:"100%"}} value={deleteScope.grade}
            disabled={deleting || !deleteScope.schoolId}
            options={[...new Set(classes.filter(c=>c.school_id===deleteScope.schoolId).map(c=>c.grade))].sort((a,b)=>a-b).map(g=>({value:g,label:g+"年级"}))}
            onChange={grade=>setScope({schoolId:deleteScope.schoolId,grade})} />
          <Select placeholder="整个年级" style={{width:"100%"}} value={deleteScope.classNo || ""}
            disabled={deleting || !deleteScope.grade}
            options={[{value:"",label:"整个年级（全部班级）"},...classes.filter(c=>c.school_id===deleteScope.schoolId && c.grade===deleteScope.grade).map(c=>({value:c.class_no,label:c.class_name}))]}
            onChange={classNo=>setScope({...deleteScope,classNo})} />
          {deletePreview && <>
            <p style={{color:"#c53030"}}>将删除 {deletePreview.count} 位学生及 {deletePreview.submissions} 份关联作品记录。</p>
            <Input placeholder={`输入人数 ${deletePreview.count} 确认删除`}
              value={confirmation} onChange={e=>setConfirmation(e.target.value)} disabled={deleting} />
          </>}
        </Space>
      </Modal>

      <Modal
        open={Boolean(resetTarget)}
        title={`重置密码 — ${resetTarget?.real_name}（${resetTarget?.username}）`}
        onOk={handleResetPassword}
        onCancel={() => {
          setResetTarget(null);
          resetForm.resetFields();
        }}
        confirmLoading={savingPwd}
        destroyOnClose
      >
        <Form form={resetForm} layout="vertical">
          <Form.Item
            name="newPassword"
            label="新密码"
            rules={[
              { required: true, message: "请输入新密码" },
              { min: 6, message: "新密码至少 6 位" }
            ]}
          >
            <Input.Password placeholder="请输入至少 6 位新密码" />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
}
