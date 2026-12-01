import { Suspense } from "react";
import { RoomView } from "@/features/room/components/room-view";

export default function RoomPage({ params }: PageProps<"/room/[id]">) {
  return (
    <Suspense fallback={null}>
      <RoomParams params={params} />
    </Suspense>
  );
}

async function RoomParams({ params }: { params: PageProps<"/room/[id]">["params"] }) {
  const { id } = await params;
  return <RoomView roomId={id} />;
}
