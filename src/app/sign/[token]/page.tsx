"use client";
import { useParams } from "next/navigation";
import SigningScreen from "@/components/SigningScreen";

export default function SignPage() {
  const params = useParams<{ token: string }>();
  return <SigningScreen token={params?.token || ""} />;
}
