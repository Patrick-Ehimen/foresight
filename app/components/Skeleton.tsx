/** A placeholder block; `className` gives its size. */
export function Skeleton({ className }: { className: string }) {
  return <span aria-hidden className={`skeleton ${className}`} />;
}

const times = (count: number) => Array.from({ length: count }, (_, i) => i);

/** Says what is loading to screen readers, which skip the blocks. */
function Loading({ label }: { label: string }) {
  return (
    <span role="status" className="sr-only">
      {label}
    </span>
  );
}

/** Fills its parent with the shape of a chart. */
export function ChartSkeleton() {
  return (
    <div className="absolute inset-0">
      <Loading label="Loading price history…" />
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="size-full animate-pulse motion-reduce:animate-none"
        aria-hidden
      >
        <path
          d="M0 72C10 72 12 60 22 62S36 76 46 64 60 40 70 44 86 34 100 26V100H0Z"
          className="fill-line/60"
        />
        <path
          d="M0 72C10 72 12 60 22 62S36 76 46 64 60 40 70 44 86 34 100 26"
          className="fill-none stroke-line-strong stroke-2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

/** Name-over-label pairs, such as volume and liquidity. */
function FactsSkeleton({ count }: { count: number }) {
  return times(count).map((i) => (
    <span key={i} className="grid gap-2 py-1">
      <Skeleton className="h-4 w-16" />
      <Skeleton className="h-3 w-12" />
    </span>
  ));
}

export function HoldingSkeleton() {
  return (
    <div>
      <Loading label="Loading your position…" />
      <Skeleton className="h-[47px] w-36" />
      <div className="mt-6 grid grid-cols-2 gap-5">
        <FactsSkeleton count={4} />
      </div>
      <Skeleton className="mt-6 h-[49px] w-full !rounded-[14px]" />
    </div>
  );
}

export function TradesSkeleton() {
  return (
    <div className="divide-y divide-line">
      <Loading label="Loading trades…" />
      {times(4).map((i) => (
        <div
          key={i}
          className="grid grid-cols-[34px_1fr_auto] items-center gap-3.5 py-[13px]"
        >
          <Skeleton className="size-[34px] !rounded-full" />
          <Skeleton className="h-4 w-3/5 max-w-60" />
          <Skeleton className="h-4 w-16" />
        </div>
      ))}
    </div>
  );
}

function CardSkeleton() {
  return (
    <div className="panel flex flex-col px-[22px] pt-[22px] pb-5">
      <div className="flex items-center justify-between">
        <Skeleton className="h-[26px] w-16 !rounded-full" />
        <Skeleton className="h-3.5 w-20" />
      </div>
      <div className="mt-3.5 mb-[18px] grid h-11 content-start gap-2.5">
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="h-4 w-1/2" />
      </div>
      <Skeleton className="mb-3 h-[41px] w-24" />
      <Skeleton className="h-1.5 w-full" />
      <div className="mt-[18px] grid grid-cols-2 gap-2">
        <Skeleton className="h-[42px] !rounded-full" />
        <Skeleton className="h-[42px] !rounded-full" />
      </div>
      <div className="mt-auto flex justify-between pt-5">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-3.5 w-12" />
      </div>
    </div>
  );
}

/** The markets page below its search box. */
export function MarketsSkeleton() {
  return (
    <>
      <Loading label="Loading markets…" />
      <section className="grid gap-6 max-md:order-2 md:grid-cols-[1fr_320px] xl:grid-cols-[1fr_380px]">
        <div className="panel grid gap-8 p-[18px] md:px-9 md:py-8 lg:grid-cols-2">
          <div>
            <div className="flex gap-2">
              <Skeleton className="h-[26px] w-16 !rounded-full" />
              <Skeleton className="h-[26px] w-32 !rounded-full" />
            </div>
            <div className="mt-3.5 mb-5 grid gap-2.5 md:mb-9 md:gap-3">
              <Skeleton className="h-5 w-11/12 md:h-[27px] md:w-4/5" />
              <Skeleton className="h-5 w-1/2 md:h-[27px] md:w-3/4" />
              <Skeleton className="h-[27px] w-3/5 max-md:hidden" />
            </div>
            <Skeleton className="h-[61px] w-32 md:h-[118px] md:w-52" />
            <div className="mt-3.5 grid grid-cols-2 gap-2 md:mt-7 md:flex md:gap-2.5">
              <Skeleton className="h-11 !rounded-full md:h-[52px] md:w-[136px]" />
              <Skeleton className="h-11 !rounded-full md:h-[52px] md:w-[130px]" />
            </div>
            <div className="mt-7 flex gap-7 max-md:hidden">
              <FactsSkeleton count={3} />
            </div>
          </div>
          <div className="relative max-lg:hidden">
            <ChartSkeleton />
          </div>
        </div>
        <div className="panel px-6 pt-6 pb-2 max-md:hidden">
          <Skeleton className="h-5 w-28" />
          <div className="mt-3 divide-y divide-line">
            {times(3).map((i) => (
              <div key={i} className="flex justify-between gap-4 py-[18px]">
                <span className="grid flex-1 gap-2">
                  <Skeleton className="h-3.5 w-full" />
                  <Skeleton className="h-3.5 w-2/3" />
                  <Skeleton className="h-3 w-20" />
                </span>
                <Skeleton className="h-7 w-11 self-center" />
              </div>
            ))}
          </div>
        </div>
      </section>
      <div className="flex gap-1.5 overflow-hidden max-md:order-1">
        {["w-[90px]", "w-[76px]", "w-[92px]", "w-[76px]", "w-28"].map(
          (width, i) => (
            <Skeleton
              key={i}
              className={`h-[38px] flex-none !rounded-full ${width}`}
            />
          ),
        )}
      </div>
      <section className="grid gap-5 max-md:hidden md:grid-cols-2 xl:grid-cols-3">
        {times(3).map((i) => (
          <CardSkeleton key={i} />
        ))}
      </section>
      <section className="order-3 grid gap-3 md:hidden">
        {times(3).map((i) => (
          <div key={i} className="panel grid gap-3 p-4">
            <div className="flex justify-between gap-6">
              <span className="grid flex-1 content-start gap-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-1/2" />
              </span>
              <Skeleton className="h-8 w-12" />
            </div>
            <Skeleton className="h-3 w-40" />
            <Skeleton className="h-1.5 w-full" />
          </div>
        ))}
      </section>
    </>
  );
}

/** A whole market page. */
export function MarketSkeleton() {
  return (
    <main className="mx-auto grid max-w-[1440px] grid-cols-1 items-start gap-x-7 gap-y-5 px-[18px] pb-32 md:px-10 md:pt-7 md:pb-12 lg:grid-cols-[minmax(0,1fr)_400px]">
      <Loading label="Loading market…" />
      <div className="col-span-full">
        <Skeleton className="size-10 !rounded-full md:hidden" />
        <Skeleton className="my-[3px] h-[15px] w-80 max-md:hidden" />
      </div>
      <div className="grid min-w-0 gap-4 md:gap-6">
        <section>
          <div className="flex gap-2">
            <Skeleton className="h-[26px] w-16 !rounded-full" />
            <Skeleton className="h-[26px] w-28 !rounded-full" />
          </div>
          <div className="mt-3 grid gap-2.5 md:mt-[18px] md:mb-6 md:gap-3">
            <Skeleton className="h-[19px] w-11/12 md:h-[30px] md:w-[480px]" />
            <Skeleton className="h-[19px] w-1/2 md:h-[30px] md:w-[280px]" />
          </div>
          <div className="flex gap-8 max-md:hidden">
            <FactsSkeleton count={4} />
          </div>
        </section>
        <section className="grid gap-4 md:rounded-[20px] md:border md:border-line md:bg-paper md:px-7 md:pt-7 md:pb-5">
          <div className="flex items-end justify-between">
            <Skeleton className="h-[68px] w-36 md:h-[79px] md:w-52" />
            <Skeleton className="h-[38px] w-60 !rounded-full max-md:hidden" />
          </div>
          <div className="relative h-[200px] md:h-[300px]">
            <ChartSkeleton />
          </div>
          <Skeleton className="h-10 w-full !rounded-full md:hidden" />
        </section>
        <div className="grid gap-4 md:gap-6 xl:grid-cols-2">
          {times(2).map((i) => (
            <div key={i} className="panel grid content-start gap-4 p-6">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="mt-4 h-[49px] w-full !rounded-[14px]" />
            </div>
          ))}
        </div>
      </div>
      <aside className="panel grid gap-5 p-[22px] max-lg:hidden">
        <Skeleton className="h-[52px] !rounded-[14px]" />
        <div className="mt-7 grid grid-cols-2 gap-2.5">
          <Skeleton className="h-16 !rounded-[14px]" />
          <Skeleton className="h-16 !rounded-[14px]" />
        </div>
        <Skeleton className="mt-7 h-[72px] !rounded-[14px]" />
        <Skeleton className="h-[34px] !rounded-full" />
        <div className="grid gap-4 border-t border-line pt-5">
          {times(5).map((i) => (
            <div key={i} className="flex justify-between">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-4 w-14" />
            </div>
          ))}
        </div>
        <Skeleton className="h-14 !rounded-full" />
      </aside>
      <div className="fixed inset-x-0 bottom-0 grid grid-cols-2 gap-2.5 border-t border-line bg-paper px-[18px] pt-3.5 pb-[max(18px,env(safe-area-inset-bottom))] lg:hidden">
        <Skeleton className="h-[52px] !rounded-full" />
        <Skeleton className="h-[52px] !rounded-full" />
      </div>
    </main>
  );
}

/** A panel with tabs and rows: the portfolio and the list of results. */
export function TableSkeleton({ label }: { label: string }) {
  return (
    <section className="panel">
      <Loading label={label} />
      <div className="flex gap-1.5 overflow-hidden px-5 py-5 md:px-6">
        {["w-20", "w-36", "w-32", "w-24"].map((width) => (
          <Skeleton
            key={width}
            className={`h-[38px] flex-none !rounded-full ${width}`}
          />
        ))}
      </div>
      {times(4).map((i) => (
        <div
          key={i}
          className="flex items-center justify-between gap-6 border-t border-line px-5 py-[18px] md:px-6"
        >
          <span className="grid flex-1 gap-2.5">
            <Skeleton className="h-4 w-11/12 max-w-96" />
            <Skeleton className="h-3 w-28" />
          </span>
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-4 w-20 max-md:hidden" />
          <Skeleton className="h-4 w-20 max-md:hidden" />
          <Skeleton className="h-9 w-[110px] !rounded-full max-md:hidden" />
        </div>
      ))}
    </section>
  );
}

/** A whole result page. */
export function ResolutionSkeleton() {
  return (
    <main className="mx-auto grid max-w-[1440px] grid-cols-1 items-start gap-x-7 gap-y-4 px-[18px] pb-28 md:gap-y-6 md:px-10 md:pt-7 md:pb-12 lg:grid-cols-[minmax(0,1fr)_400px]">
      <Loading label="Loading result…" />
      <div className="col-span-full">
        <Skeleton className="size-10 !rounded-full md:hidden" />
        <Skeleton className="my-[3px] h-[15px] w-80 max-md:hidden" />
      </div>
      <div className="grid min-w-0 gap-4 md:gap-6">
        <div>
          <div className="flex gap-2">
            <Skeleton className="h-[26px] w-20 !rounded-full" />
            <Skeleton className="h-[26px] w-44 !rounded-full" />
          </div>
          <div className="mt-3 grid gap-2.5 md:mt-[18px] md:gap-3">
            <Skeleton className="h-[19px] w-11/12 md:h-[30px] md:w-[480px]" />
            <Skeleton className="h-[19px] w-1/2 md:h-[30px] md:w-[280px]" />
          </div>
        </div>
        <div className="panel grid grid-cols-5 px-4 py-5 md:px-8 md:py-7">
          {times(5).map((i) => (
            <span key={i} className="grid gap-2">
              <Skeleton className="mb-1 size-8 !rounded-full md:mb-2" />
              <Skeleton className="h-3.5 w-4/5 max-w-20" />
              <Skeleton className="h-3 w-24 max-md:hidden" />
            </span>
          ))}
        </div>
        <div className="panel grid gap-6 p-5 md:grid-cols-2 md:gap-8 md:p-8">
          {times(2).map((i) => (
            <span key={i} className="grid content-start gap-4">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-[76px] w-48 max-w-full md:h-[100px]" />
              <Skeleton className="h-3.5 w-4/5" />
            </span>
          ))}
          <div className="col-span-full grid grid-cols-2 gap-4 border-t border-line pt-6 md:grid-cols-4">
            <FactsSkeleton count={4} />
          </div>
        </div>
      </div>
      <aside className="grid gap-4 md:gap-6">
        {times(2).map((i) => (
          <div key={i} className="panel grid gap-4 p-6">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="mt-2 h-[54px] w-full !rounded-full" />
          </div>
        ))}
      </aside>
    </main>
  );
}
