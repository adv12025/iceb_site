import ClubDirectory from "@/components/clubs/ClubDirectory";
import content from "@/data/content.json";

export const metadata = {
  title: "Clubs · ICE B Hub",
  description: "Find NIT Trichy clubs and their officially listed faculty advisors.",
};

export default function ClubsPage() {
  return <ClubDirectory content={content} />;
}
