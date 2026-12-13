import { RoomClient } from '@/components/RoomClient';

export default function RoomPage({ params }: { params: { code: string } }) {
  return <RoomClient code={decodeURIComponent(params.code).toUpperCase()} />;
}
