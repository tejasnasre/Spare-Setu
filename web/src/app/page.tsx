import { AppFeaturesCarousel } from "@/components/AppFeaturesCarousel";
import { DataBridgePhotoGrid } from "@/components/DataBridgePhotoGrid";
import { DemoVideoSection } from "@/components/DemoVideoSection";
import { DownloadsSection } from "@/components/DownloadsSection";
import { Footer } from "@/components/Footer";
import { HeroSection } from "@/components/HeroSection";
import { Navbar } from "@/components/Navbar";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--fg)]">
      <Navbar />
      <HeroSection />
      <main className="flex-1">
        <AppFeaturesCarousel />
        <DataBridgePhotoGrid />
        <DemoVideoSection />
        <DownloadsSection />
      </main>
      <Footer />
    </div>
  );
}
