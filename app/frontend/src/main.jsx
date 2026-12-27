import React from "react";
import ReactDOM from "react-dom/client";
import { ConfigProvider } from "antd";
import zhCN from "antd/locale/zh_CN";
import "./styles/yunhui.css";
import App from "./App";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ConfigProvider
      locale={zhCN}
      theme={{
        token: {
          colorPrimary: "#047EBF",
          colorInfo: "#047EBF",
          colorSuccess: "#2A8F7A",
          colorWarning: "#F8B532",
          colorBgLayout: "#F3FAFE",
          colorBgContainer: "#FFFFFF",
          colorBorderSecondary: "#D2E9F7",
          colorText: "#163247",
          colorTextSecondary: "#4E7896",
          borderRadius: 10,
          fontFamily: '"Noto Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif'
        },
        components: {
          Button: {
            controlHeight: 38,
            fontWeight: 500
          },
          Card: {
            borderRadiusLG: 14
          },
          Table: {
            borderColor: "#EDE5D7"
          }
        }
      }}
    >
      <App />
    </ConfigProvider>
  </React.StrictMode>
);
