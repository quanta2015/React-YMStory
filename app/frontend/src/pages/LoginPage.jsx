import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Form, Input, Button, Space, message } from "antd";
import { UserOutlined, LockOutlined } from "@ant-design/icons";
import { useAuth, getHomePathByRole } from "../context/AuthContext";
import { getErrorMessage } from "../api/client";
import childrenImage from "../assets/yumei-children.webp";
import {
  YunhuiCrest,
  YunmeiStoryWordmark,
  MobileMeadowFooter,
  StoryBadgeIcon,
  CloudWaveBackdrop
} from "../components/YunhuiBrand";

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
    <div className="yh-login-shell">
      {/* Left: Sunlit Picture-Book Story Hero in YHPS VI Colors */}
      <section className="yh-login-hero">
        <CloudWaveBackdrop />

        <div className="yh-reveal yh-login-school-header" style={{ position: "relative", zIndex: 1 }}>
          <Space align="center" size={14}>
            <YunhuiCrest size={54} light />
            <div>
              <div
                className="yh-serif"
                style={{ fontSize: 19, fontWeight: 700, letterSpacing: "0.08em", color: "#045E91" }}
              >
                杭州市余杭区云会小学
              </div>
              <div
                style={{
                  fontSize: 12.5,
                  color: "#2B77A3",
                  letterSpacing: "0.06em",
                  marginTop: 2,
                  fontWeight: 500
                }}
              >
                浙江省故事特色学校　浙江省现代化学校
              </div>
            </div>
          </Space>
        </div>

        <div
          className="yh-reveal yh-delay-1 yh-login-hero-body"
          style={{ position: "relative", zIndex: 1, margin: "18px 0" }}
        >
          <div
            className="yh-login-hero-badge"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "5px 14px",
              borderRadius: 99,
              border: "1px solid rgba(4, 126, 191, 0.22)",
              background: "rgba(255, 255, 255, 0.84)",
              boxShadow: "0 4px 14px rgba(4, 126, 191, 0.08)",
              color: "#047EBF",
              fontSize: 12.5,
              fontWeight: 600,
              letterSpacing: "0.06em",
              marginBottom: 14
            }}
          >
            <span>浙江省少儿故事讲演基地</span>
            <span style={{ color: "#F8B532", fontWeight: 700 }}>·</span>
            <span>《云美故事》精品课程</span>
          </div>

          <h1
            className="yh-serif yh-login-hero-title"
            style={{
              margin: "0 0 12px",
              fontSize: "clamp(30px, 3.6vw, 44px)",
              lineHeight: 1.24,
              fontWeight: 700,
              color: "#045E91",
              letterSpacing: "0.04em"
            }}
          >
            云美故事 · <span style={{ color: "#E99B16" }}>声动精彩童年</span>
          </h1>

          <p
            className="yh-serif yh-login-hero-desc"
            style={{
              margin: "0 0 14px",
              fontSize: 15,
              lineHeight: 1.85,
              color: "#2F688B",
              maxWidth: 460
            }}
          >
            有故事的学校 · 有温度的教育 · 有精彩的童年。
            <br />
            翻开云美书卷，用真挚童声讲述有温度的校园故事。
          </p>

          <figure className="yh-login-mascot">
            <div className="yh-login-mascot-halo" aria-hidden="true" />
            <figcaption className="yh-login-mascot-greeting">
              <span>故事开场啦</span>
              <strong>今天，你想讲什么故事？</strong>
            </figcaption>
            <img
              src={childrenImage}
              alt="云美故事吉祥物手持话筒，邀请同学们讲故事"
              width="846"
              height="1050"
              fetchPriority="high"
              decoding="async"
            />
          </figure>

          {/* Centered School Motto Pill */}
          <div
            className="yh-login-hero-pillars"
            style={{ display: "flex", justifyContent: "center", width: "100%" }}
          >
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                fontSize: 13.5,
                fontWeight: 600,
                color: "#047EBF",
                background: "rgba(255, 255, 255, 0.9)",
                border: "1.5px solid #89D2F2",
                boxShadow: "0 6px 18px rgba(4, 126, 191, 0.1)",
                borderRadius: 99,
                padding: "7px 22px",
                letterSpacing: "0.1em"
              }}
            >
              <StoryBadgeIcon type="book" />
              <span>求真 · 向善 · 至美</span>
            </span>
          </div>
        </div>

        <div
          className="yh-reveal yh-delay-2 yh-login-hero-footer"
          style={{
            position: "relative",
            zIndex: 1,
            borderTop: "1px dashed rgba(4, 126, 191, 0.25)",
            paddingTop: 14,
            fontSize: 14,
            fontWeight: 600,
            color: "#047EBF",
            letterSpacing: "0.14em",
            display: "flex",
            alignItems: "center",
            gap: 8
          }}
        >
          <span
            aria-hidden="true"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 24,
              height: 24,
              borderRadius: "50%",
              background: "rgba(248, 181, 50, 0.2)",
              color: "#E59B14",
              fontSize: 13
            }}
          >
            ✦
          </span>
          <span className="yh-serif">满园故事，自由生长</span>
        </div>
      </section>

      {/* Right: Soft Cloud-Paper Login Form */}
      <section className="yh-login-panel yh-login-panel-playful">
        <div
          className="yh-card yh-reveal yh-delay-1 yh-login-card yh-login-card-playful"
          style={{ width: "100%", maxWidth: 420, padding: "36px 36px 32px" }}
        >
          <div className="yh-login-card-wordmark" style={{ marginBottom: 24 }}>
            <YunmeiStoryWordmark />
          </div>

          <div className="yh-login-mobile-card-title">
            <span style={{ color: "#F8B532" }}>★</span>
            <span>故事小舞台 · 账号登录</span>
            <span style={{ color: "#F8B532" }}>★</span>
          </div>

          <Form layout="vertical" onFinish={onFinish} size="large" requiredMark={false}>
            <Form.Item
              name="username"
              label={<span style={{ fontWeight: 600, color: "#045E91" }}>用户名 / 学号 / 账号</span>}
              rules={[{ required: true, message: "请输入用户名" }]}
            >
              <Input
                prefix={<UserOutlined style={{ color: "#047EBF" }} />}
                placeholder="请输入账号"
                autoComplete="username"
                style={{ borderRadius: 12 }}
              />
            </Form.Item>
            <Form.Item
              name="password"
              label={<span style={{ fontWeight: 600, color: "#045E91" }}>登录密码</span>}
              rules={[{ required: true, message: "请输入密码" }]}
            >
              <Input.Password
                prefix={<LockOutlined style={{ color: "#F8B532" }} />}
                placeholder="请输入密码"
                autoComplete="current-password"
                style={{ borderRadius: 12 }}
              />
            </Form.Item>
            <Form.Item style={{ marginTop: 26, marginBottom: 12 }}>
              <Button
                type="primary"
                htmlType="submit"
                loading={submitting}
                block
                className="yh-login-submit-btn"
                style={{
                  height: 46,
                  fontSize: 15.5,
                  fontWeight: 600,
                  borderRadius: 14,
                  letterSpacing: "0.14em"
                }}
              >
                登 录
              </Button>
            </Form.Item>
          </Form>

          <div
            style={{
              marginTop: 18,
              paddingTop: 14,
              borderTop: "1px dashed #CBE7F7",
              textAlign: "center",
              fontSize: 12,
              color: "#527F9E",
              letterSpacing: "0.06em"
            }}
          >
            红色基因 · 故事特色 · 融合发展
          </div>
        </div>

        {/* Mobile-only playful story-garden footer with rolling hills & flowers */}
        <div className="yh-login-mobile-meadow">
          <MobileMeadowFooter />
          <div className="yh-login-mobile-footer">
            <span style={{ color: "#F8B532" }}>✦</span>
            <span>满园故事，自由生长</span>
            <span style={{ color: "#F8B532" }}>✦</span>
          </div>
        </div>
      </section>
    </div>
  );
}
