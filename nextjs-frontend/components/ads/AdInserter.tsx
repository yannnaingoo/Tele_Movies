import { AdSlot } from "./AdSlot";
export type Ad = { id: string; placement: string; code: string; display_order: number };
export function AdInserter({ placement, ads }: { placement: string; ads: Ad[] }) {
  const matching = ads
    .filter((ad) => ad.placement === placement)
    .sort((a, b) => a.display_order - b.display_order);
  return (
    <>
      {matching.map((ad) => (
        <AdSlot key={ad.id} id={ad.id} code={ad.code} />
      ))}
    </>
  );
}
