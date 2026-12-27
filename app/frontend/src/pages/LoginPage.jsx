import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Form, Input, Button, message } from "antd";
import { ArrowRightOutlined, UserOutlined, LockOutlined, StarFilled } from "@ant-design/icons";
import { useAuth, getHomePathByRole } from "../context/AuthContext";
import { getErrorMessage } from "../api/client";
import StoryLayout from "../components/story/StoryLayout";

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);

  const onFinish = async (values) => {
    setSubmitting(true);
    try {
      const user = await login(values.username, values.password);
      message.success(`欢迎回到云美故事，${user.real_name || user.username || "同学"}`);
      navigate(getHomePathByRole(user.role), { replace: true });
    } catch (err) {
      message.error(getErrorMessage(err, "登录失败"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <StoryLayout className="story-login">
      <section className="story-card" aria-labelledby="login-title">
        <div className="story-ribbon" aria-hidden="true"><StarFilled /></div>
        <h2 id="login-title">欢迎回来</h2>
        <p>登录云美故事，开启讲述之旅</p>
        <Form layout="vertical" onFinish={onFinish} size="large" requiredMark={false}>
          <Form.Item name="username" label="账号" rules={[{ required: true, message: "请输入账号或学号" }]}>
            <Input prefix={<UserOutlined />} placeholder="请输入账号或学号" autoComplete="username" />
          </Form.Item>
          <Form.Item name="password" label="密码" rules={[{ required: true, message: "请输入密码" }]}>
            <Input.Password prefix={<LockOutlined />} placeholder="请输入密码" autoComplete="current-password" />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={submitting} block>
            <span>登 录</span>{!submitting && <ArrowRightOutlined />}
          </Button>
        </Form>
        <footer><StarFilled />求真 · 向善 · 至美<StarFilled /></footer>
      </section>
    </StoryLayout>
  );
}
