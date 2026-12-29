import { Suspense } from "react";

import { ResolutionPage } from "@/components/ResolutionPage";
import { ResolutionSkeleton } from "@/components/Skeleton";

export const metadata = { title: "Result · Foresight" };

export default function Page({ params }: PageProps<"/resolve/[id]">) {
  return (
    <Suspense fallback={<ResolutionSkeleton />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: Pick<PageProps<"/resolve/[id]">, "params">) {
  const { id } = await params;
  return <ResolutionPage key={id} address={id} />;
}
