import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Form, Input, Button, message } from "antd";
import { ArrowRightOutlined, UserOutlined, LockOutlined, PauseOutlined, CaretRightFilled, StarFilled } from "@ant-design/icons";
import { useAuth, getHomePathByRole } from "../context/AuthContext";
import { getErrorMessage } from "../api/client";
import crest from "../assets/yunhui-logo.svg";
import title from "../assets/story-title.svg";
import StoryStage from "../components/story/StoryStage";
import StorySky from "../components/story/StorySky";
import "../styles/login.css";

function Wave() {
  return (
    <span className="story-wave" aria-hidden="true">
      {[7, 16, 25, 13, 6].map(height => <i key={height} style={{ height }} />)}
    </span>
  );
}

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

  const [paused, setPaused] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => setPaused(motion.matches);
    motion.addEventListener("change", syncMotion);
    return () => motion.removeEventListener("change", syncMotion);
  }, []);
  const motionLabel = paused ? "播放动画" : "暂停动画";

  return (
    <main className="story-login" data-paused={paused}>
      <StorySky />
      <header className="story-header">
        <img src={crest} alt="云会小学校徽" />
        <div>
          杭州市余杭区云会小学
          <small>YUNHUI PRIMARY SCHOOL</small>
        </div>
        <button type="button" aria-label={motionLabel} title={motionLabel} onClick={() => setPaused(!paused)}>
          {paused ? <CaretRightFilled /> : <PauseOutlined />}
        </button>
      </header>
      <div className="story-layout">
        <section className="story-hero">
          <h1><img src={title} alt="云美故事" /></h1>
          <p><Wave />用声音，讲好每一个故事<Wave /></p>
          <StoryStage paused={paused} />
        </section>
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
      </div>
    </main>
  );
}
