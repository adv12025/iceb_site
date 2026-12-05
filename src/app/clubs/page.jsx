import ClubDirectory from "@/components/clubs/ClubDirectory";
import content from "@/data/content.json";

export const metadata = {
  title: "Club Space · ICE B Hub",
  description: "Discover NIT Trichy clubs, official profiles, advisor contacts and club-linked updates. Keep your favourites in your own Club Space.",
};

export default function ClubsPage() {
  return <ClubDirectory content={content} />;
}
