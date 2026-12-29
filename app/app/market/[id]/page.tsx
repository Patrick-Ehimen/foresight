import { Suspense } from "react";

import { MarketPage } from "@/components/MarketPage";
import { MarketSkeleton } from "@/components/Skeleton";

export default function Page({
  params,
  searchParams,
}: PageProps<"/market/[id]">) {
  return (
    <Suspense fallback={<MarketSkeleton />}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({
  params,
  searchParams,
}: Pick<PageProps<"/market/[id]">, "params" | "searchParams">) {
  const [{ id }, { outcome, side }] = await Promise.all([params, searchParams]);
  return (
    <MarketPage
      key={id}
      address={id}
      initialOutcome={Number(outcome)}
      selling={side === "sell"}
    />
  );
}
