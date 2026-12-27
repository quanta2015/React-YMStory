import React, { useEffect, useRef } from "react";
import still from "../../assets/story-stage.webp";

export default function StoryStage({ paused }) {
  const canvas = useRef(null);
  const scene = useRef();
  const isPaused = useRef(paused);
  useEffect(() => {
    isPaused.current = paused;
    scene.current?.pause(paused);
  }, [paused]);

  useEffect(() => {
    let active = true;
    import("./scene").then(({ mountStory }) => {
      if (!active) return;
      scene.current = mountStory(canvas.current);
      scene.current?.pause(isPaused.current);
    }).catch((error) => console.warn("故事场景使用静态插画", error));
    return () => {
      active = false;
      scene.current?.dispose();
    };
  }, []);

  return (
    <div className="story-stage" role="img" aria-label="戴着紫色云朵头饰的吉祥物站在翻开的故事书上，挥着手对话筒讲故事">
      <canvas ref={canvas} />
      <img src={still} alt="" />
    </div>
  );
}
