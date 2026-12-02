"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

const SimMap = dynamic(() => import("@/components/tracking/sim-map"), {
  ssr: false,
  loading: () => <Skeleton className="h-[340px] w-full rounded-2xl" />,
});

export default function SimMapLoader(props) {
  return <SimMap {...props} />;
}
