import { DataBridgeShowcase } from "@/components/DataBridgeShowcase";
import { DemoVideoSection } from "@/components/DemoVideoSection";
import { DownloadsSection } from "@/components/DownloadsSection";
import { EcosystemRolloutSection } from "@/components/EcosystemRolloutSection";
import { Footer } from "@/components/Footer";
import { HeroSection } from "@/components/HeroSection";
import { Navbar } from "@/components/Navbar";
import { ProblemSection } from "@/components/ProblemSection";
import { SmartMatchSimulator } from "@/components/SmartMatchSimulator";
import { WhatWeBuiltSection } from "@/components/WhatWeBuiltSection";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--fg)]">
      <Navbar />
      <main className="flex-1">
        <HeroSection />
        <ProblemSection />
        <SmartMatchSimulator />
        <WhatWeBuiltSection />
        <DataBridgeShowcase />
        <DemoVideoSection />
        <EcosystemRolloutSection />
        <DownloadsSection />
      </main>
      <Footer />
    </div>
  );
}
