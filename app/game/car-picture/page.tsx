import { notFound } from "next/navigation";
import CarPicture, { PartPicture } from "@/components/game/garage/CarPicture";
import { CATALOG, isCar, type Category } from "@/components/game/garage/catalog";

/** One car, or one body part as in `front-1`, on nothing, for scripts/build-car-pictures.mjs. It is not part of the site. */
export default async function CarPicturePage({ searchParams }: { searchParams: Promise<{ car?: string; part?: string }> }) {
  const { car, part } = await searchParams;
  if (process.env.NODE_ENV === "production") notFound();
  const [category, option] = part?.split("-") ?? [];
  if (Object.hasOwn(CATALOG, category ?? "") && CATALOG[category as Category].options[Number(option)]) return <PartPicture category={category as Category} option={Number(option)} />;
  if (!isCar(car)) notFound();
  return <CarPicture car={car} />;
}
