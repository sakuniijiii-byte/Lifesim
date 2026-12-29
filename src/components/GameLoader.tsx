"use client";
import dynamic from "next/dynamic";

const GameView = dynamic(() => import("./GameView"), {
  ssr: false,
  loading: () => <div className="grid h-dvh place-items-center font-serif text-3xl">Saltmere</div>,
});
export default function GameLoader() {
  return <GameView />;
}
