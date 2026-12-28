import { DataBridge } from "@/components/DataBridge";
import { Downloads } from "@/components/Downloads";
import { Footer } from "@/components/Footer";
import { Opening } from "@/components/Opening";
import { OrderSteps } from "@/components/OrderSteps";
import { SiteBar } from "@/components/SiteBar";
import {
  DemoVideo,
  PrivateSellers,
  Problem,
  SearchWays,
  StockTools,
  SubstituteCheck,
} from "@/components/Sections";

export default function Home() {
  return (
    <>
      <SiteBar />
      <main>
        <Opening />
        <Problem />
        <OrderSteps />
        <SubstituteCheck />
        <SearchWays />
        <PrivateSellers />
        <StockTools />
        <DataBridge />
        <DemoVideo />
        <Downloads />
      </main>
      <Footer />
    </>
  );
}
