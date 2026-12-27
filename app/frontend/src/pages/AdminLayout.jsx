import React, { useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Layout, Menu, Button, Space, Typography, Drawer } from "antd";
import {
  BarChartOutlined,
  UploadOutlined,
  TeamOutlined,
  LogoutOutlined,
  KeyOutlined,
  MenuOutlined
} from "@ant-design/icons";
import { useAuth } from "../context/AuthContext";
import ChangePasswordModal from "../components/ChangePasswordModal";
import { YunhuiCrest } from "../components/YunhuiBrand";

const { Header, Sider, Content } = Layout;
const { Text } = Typography;

const PAGE_TITLES = {
  "/admin/scores": "全校故事成绩管理与导出",
  "/admin/import": "师生名单导入与班级关联",
  "/admin/users": "师生账号与权限管理"
};

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [pwdOpen, setPwdOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const selectedKey = location.pathname.startsWith("/admin/import")
    ? "/admin/import"
    : location.pathname.startsWith("/admin/users")
      ? "/admin/users"
      : "/admin/scores";

  const handleMenuClick = ({ key }) => {
    navigate(key);
    setDrawerOpen(false);
  };

  const siderContent = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        justifyContent: "space-between"
      }}
    >
      <div>
        <div
          style={{
            padding: "20px 18px 18px",
            borderBottom: "1px solid rgba(255,253,249,0.1)",
            display: "flex",
            alignItems: "center",
            gap: 12
          }}
        >
          <YunhuiCrest size={38} light />
          <div>
            <div
              className="yh-serif"
              style={{ color: "#FFFDF9", fontSize: 16, fontWeight: 700, letterSpacing: "0.06em" }}
            >
              云美故事
            </div>
            <div style={{ color: "rgba(247,242,231,0.65)", fontSize: 11, letterSpacing: "0.04em" }}>
              杭州市余杭区云会小学
            </div>
          </div>
        </div>

        <div style={{ paddingTop: 14 }}>
          <Menu
            theme="dark"
            mode="inline"
            selectedKeys={[selectedKey]}
            onClick={handleMenuClick}
            items={[
              { key: "/admin/scores", icon: <BarChartOutlined />, label: "成绩查询与导出" },
              { key: "/admin/import", icon: <UploadOutlined />, label: "人员与班级导入" },
              { key: "/admin/users", icon: <TeamOutlined />, label: "账号管理" }
            ]}
          />
        </div>
      </div>

      <div
        style={{
          padding: "16px 18px",
          borderTop: "1px solid rgba(255,253,249,0.16)",
          color: "rgba(255,253,249,0.82)",
          fontSize: 11.5,
          lineHeight: 1.8
        }}
      >
        <div className="yh-serif" style={{ color: "#F8B532", fontSize: 12.5, fontWeight: 600, marginBottom: 4 }}>
          求真 · 向善 · 至美
        </div>
        <div>浙江省故事特色学校</div>
        <div>浙江省现代化学校</div>
      </div>
    </div>
  );

  return (
    <Layout className="yh-admin-shell" style={{ height: "100vh", overflow: "hidden" }}>
      <Sider width={236} className="yh-admin-sider yh-desktop-only">
        {siderContent}
      </Sider>

      <Drawer
        placement="left"
        width={240}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        closable={false}
        styles={{
          body: {
            padding: 0,
            background: "linear-gradient(180deg, #036094 0%, #047ebf 58%, #1694d4 100%)"
          }
        }}
      >
        {siderContent}
      </Drawer>

      <Layout
        className="yh-paper-bg yh-admin-shell"
        style={{ height: "100vh", overflow: "hidden", display: "flex", flexDirection: "column" }}
      >
        <Header
          style={{
            background: "rgba(255, 253, 249, 0.94)",
            backdropFilter: "blur(8px)",
            borderBottom: "1px solid var(--yh-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 16px",
            height: 58,
            lineHeight: "normal",
            flexShrink: 0
          }}
        >
          <Space align="center" size={10} style={{ minWidth: 0, flex: 1 }}>
            <Button
              className="yh-mobile-only"
              type="text"
              icon={<MenuOutlined />}
              onClick={() => setDrawerOpen(true)}
            />
            <span
              className="yh-serif"
              style={{
                fontSize: 16,
                fontWeight: 700,
                color: "var(--yh-ink)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap"
              }}
            >
              {PAGE_TITLES[selectedKey]}
            </span>
            <span className="yh-seal yh-desktop-only">管理员</span>
          </Space>

          <Space size={8}>
            <Text type="secondary" className="yh-desktop-only" style={{ fontSize: 13 }}>
              {user?.real_name}（{user?.username}）
            </Text>
            <Button size="small" icon={<KeyOutlined />} onClick={() => setPwdOpen(true)}>
              改密
            </Button>
            <Button size="small" icon={<LogoutOutlined />} onClick={logout}>
              退出
            </Button>
          </Space>
        </Header>

        <Content
          className="yh-admin-content"
          style={{
            padding: 18,
            flex: 1,
            minHeight: 0,
            overflow: "hidden",
            display: "flex",
            flexDirection: "column"
          }}
        >
          <Outlet />
        </Content>
      </Layout>

      <ChangePasswordModal open={pwdOpen} onClose={() => setPwdOpen(false)} />
    </Layout>
  );
}
