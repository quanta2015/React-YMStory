import React, { useState } from "react";
import { Modal, Form, Input, message } from "antd";
import client, { getErrorMessage } from "../api/client";

export default function ChangePasswordModal({ open, onClose }) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);

  const handleOk = async () => {
    try {
      const values = await form.validateFields();
      if (values.newPassword !== values.confirmPassword) {
        message.error("两次输入的新密码不一致");
        return;
      }
      setSaving(true);
      await client.post("/auth/change-password", {
        oldPassword: values.oldPassword,
        newPassword: values.newPassword
      });
      message.success("密码修改成功");
      form.resetFields();
      onClose();
    } catch (err) {
      if (err?.errorFields) return;
      message.error(getErrorMessage(err, "修改密码失败"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title="修改登录密码"
      onOk={handleOk}
      onCancel={onClose}
      confirmLoading={saving}
      destroyOnClose
    >
      <Form form={form} layout="vertical">
        <Form.Item name="oldPassword" label="原密码" rules={[{ required: true, message: "请输入原密码" }]}>
          <Input.Password />
        </Form.Item>
        <Form.Item
          name="newPassword"
          label="新密码"
          rules={[
            { required: true, message: "请输入新密码" },
            { min: 6, message: "新密码至少 6 位" }
          ]}
        >
          <Input.Password />
        </Form.Item>
        <Form.Item name="confirmPassword" label="确认新密码" rules={[{ required: true, message: "请再次输入新密码" }]}>
          <Input.Password />
        </Form.Item>
      </Form>
    </Modal>
  );
}
