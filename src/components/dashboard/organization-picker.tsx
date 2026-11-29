"use client";

import { ContextSwitcher } from "panel-frame-ui";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Organization = { organizationId: string; organizationName: string };

export function OrganizationPicker({
  organizations,
  selectedId,
}: {
  organizations: Organization[];
  selectedId: string;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const options = organizations.map((organization) => ({
    value: organization.organizationId,
    label: organization.organizationName,
  }));
  async function select(organizationId: string) {
    setError("");
    const response = await fetch("/api/organizations/select", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId }),
    });
    if (!response.ok) {
      setError("Could not switch organization.");
      return;
    }
    router.refresh();
  }
  return (
    <div className="org-picker-wrap">
      <ContextSwitcher
        aria-label="Organization"
        label="Organization"
        options={options}
        value={selectedId}
        onValueChange={select}
      />
      {error ? (
        <span className="form-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
