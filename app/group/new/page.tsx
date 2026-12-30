"use client";

import { NewForm } from "@/components/new-form";
import { Bar, Broken } from "@/components/ui";
import { useGatherings, useGroups } from "@/lib/store";

export default function NewGroup() {
  const list = useGatherings(), groups = useGroups();
  return (
    <div className="app">
      <Bar title="그룹 만들기" />
      {(list === null || groups === null) && <Broken />}
      {list && groups && <NewForm list={list} what="그룹" />}
    </div>
  );
}
