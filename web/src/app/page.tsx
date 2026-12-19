import { DataBridgeShowcase } from "@/components/DataBridgeShowcase";
import { DemoVideoSection } from "@/components/DemoVideoSection";
import { DownloadsSection } from "@/components/DownloadsSection";
import { Footer } from "@/components/Footer";
import { HeroSection } from "@/components/HeroSection";
import { ProblemSection } from "@/components/ProblemSection";
import { SmartMatchSimulator } from "@/components/SmartMatchSimulator";
import { SubstituteSection } from "@/components/SubstituteSection";
import { WhatWeBuiltSection } from "@/components/WhatWeBuiltSection";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--fg)]">
      <HeroSection />
      <main className="ts-flow flex-1">
        <ProblemSection />
        <SmartMatchSimulator />
        <WhatWeBuiltSection />
        <SubstituteSection />
        <DataBridgeShowcase />
        <DemoVideoSection />
        <DownloadsSection />
      </main>
      <Footer />
    </div>
  );
}
