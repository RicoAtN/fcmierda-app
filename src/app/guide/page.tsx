import type { Metadata } from "next";
import Menu from "@/components/Menu";
import Footer from "@/components/Footer";
import GuideClient from "./GuideClient";

export const metadata: Metadata = {
  title: "Handleiding & Uitleg | FC Mierda",
  description:
    "Stap-voor-stap uitleg over hoe de FC Mierda website werkt voor supporters en kijkers, spelers en team captains.",
};

export default function GuidePage() {
  return (
    <div className="relative min-h-screen flex flex-col items-center w-full bg-gray-900 text-white overflow-x-hidden">
      <Menu />
      <main className="w-full flex-1 flex flex-col items-center pt-24 sm:pt-36 pb-16 sm:pb-20 px-3.5 sm:px-6">
        <GuideClient />
      </main>
      <Footer />
    </div>
  );
}
