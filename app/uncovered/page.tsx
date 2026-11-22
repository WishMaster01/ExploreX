import { CommunityDiscoveries } from "./community-discoveries";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "ExploreX Uncovered | Local discoveries",
  description: "Community-submitted travel discoveries under review.",
  robots: { index: false, follow: false },
};
export default function UncoveredPage() {
  return <CommunityDiscoveries />;
}
