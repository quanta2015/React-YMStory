import React, { useEffect, useState } from "react";
import { PauseOutlined, CaretRightFilled } from "@ant-design/icons";
import crest from "../../assets/yunhui-logo.svg";
import title from "../../assets/story-title.svg";
import StoryStage from "./StoryStage";
import StorySky from "./StorySky";
import "../../styles/login.css";

function Wave() {
  return (
    <span className="story-wave" aria-hidden="true">
      {[7, 16, 25, 13, 6].map(height => <i key={height} style={{ height }} />)}
    </span>
  );
}

export default function StoryLayout({ className, identity, actions, children }) {
  const [paused, setPaused] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => setPaused(motion.matches);
    motion.addEventListener("change", syncMotion);
    return () => motion.removeEventListener("change", syncMotion);
  }, []);
  const motionLabel = paused ? "播放动画" : "暂停动画";

  return (
    <main className={`story-world ${className}`} data-paused={paused}>
      <StorySky />
      <header className="story-header">
        <img src={crest} alt="云会小学校徽" />
        {identity ?? (
          <div>
            杭州市余杭区云会小学
            <small>YUNHUI PRIMARY SCHOOL</small>
          </div>
        )}
        <button className="story-motion" type="button" aria-label={motionLabel} title={motionLabel} onClick={() => setPaused(!paused)}>
          {paused ? <CaretRightFilled /> : <PauseOutlined />}
        </button>
        {actions}
      </header>
      <div className="story-layout">
        <section className="story-hero">
          <h1><img src={title} alt="云美故事" /></h1>
          <p><Wave />用声音，讲好每一个故事<Wave /></p>
          <StoryStage paused={paused} />
        </section>
        {children}
      </div>
    </main>
  );
}
