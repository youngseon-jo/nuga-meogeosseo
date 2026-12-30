"use client";

import { NewForm } from "@/components/new-form";
import { Bar, Broken } from "@/components/ui";
import { useGatherings } from "@/lib/store";

export default function NewGathering() {
  const list = useGatherings();
  return (
    <div className="app">
      <Bar title="모임 만들기" />
      {list === null && <Broken />}
      {list && <NewForm list={list} />}
    </div>
  );
}
