"use client";

import { useState } from "react";

export type Revision = {
  inherit?: boolean;
  version: number;
  brand: string;
  state: "draft" | "approved" | "published";
};

export type BrandConfig = {
  branchId: string | null;
  branches: { id: string; provider: string }[];
  organizationBrand: string;
  branchLocked: boolean;
  inherited: boolean;
  brand: string;
  access: "draft" | "review" | "read";
  history: Revision[];
};

export type ConfigChange =
  | { inherit: true; expectedVersion: number }
  | { brand: string; expectedVersion: number }
  | { restoreVersion: number; expectedVersion: number }
  | { version: number; action: "approve" | "publish" };

const accessDescriptions: Record<BrandConfig["access"], string> = {
  draft:
    "Create a new branding draft or restore a previously published version. A separate reviewer can approve and publish it.",
  review:
    "Review the latest draft, approve the branding, then publish the approved version.",
  read: "View your organization's active branding and version history.",
};

export function BrandSettings({
  config,
  busy,
  change,
}: {
  config: BrandConfig;
  busy: boolean;
  change: (change: ConfigChange) => Promise<void>;
}) {
  const [draft, setDraft] = useState(config.history[0]?.brand ?? config.brand);
  const [previewVersion, setPreviewVersion] = useState<number | null>(null);
  const latest = config.history[0];
  const [inherit, setInherit] = useState(
    latest?.state !== "published" && !!latest?.inherit,
  );
  const expectedVersion = latest?.version ?? 0;
  const activeVersion = config.history.find(
    (revision) => revision.state === "published",
  );
  const selectedPreview = config.history.find(
    (revision) => revision.version === previewVersion,
  );
  const useParent = selectedPreview
    ? selectedPreview.inherit
    : config.access === "draft"
      ? inherit
      : latest?.inherit;
  const preview = useParent
    ? config.organizationBrand
    : (selectedPreview?.brand ??
      (config.access === "draft" ? draft.trim() : latest?.brand) ??
      config.brand);
  const valid =
    inherit ||
    (draft.trim().length > 0 && draft.length <= 60 && !/[<>]/.test(draft));

  return (
    <div className="brand-settings">
      <div className="config-grid">
        <section className="panel config-panel" aria-labelledby="active-brand">
          <div className="panel-header">
            <div>
              <h2 id="active-brand">Published branding</h2>
              <p>
                {config.branchId
                  ? "Active at this branch"
                  : "Default for the organization"}
              </p>
            </div>
            <span className="status status-confirmed">
              <span aria-hidden="true" />
              Active
            </span>
          </div>
          <p className="active-brand-name" data-testid="active-brand">
            {config.brand}
          </p>
          <p className="config-note">
            {activeVersion
              ? `Version ${activeVersion.version}`
              : config.branchId
                ? "No local version"
                : "Platform default"}{" "}
            ·{" "}
            {config.branchId
              ? config.inherited
                ? "Inherits organization branding"
                : "Branch override"
              : "Organization"}
          </p>
          <div className="config-access">
            <strong>
              {config.access === "draft"
                ? "Draft editor"
                : config.access === "review"
                  ? "Configuration reviewer"
                  : "Read-only access"}
            </strong>
            <p>{accessDescriptions[config.access]}</p>
          </div>
        </section>
        <section
          className="panel config-panel"
          aria-labelledby="preview-heading"
        >
          <div className="panel-header">
            <div>
              <h2 id="preview-heading">Workspace preview</h2>
              <p>
                {selectedPreview
                  ? `Version ${selectedPreview.version}`
                  : config.access === "draft"
                    ? "Your proposed brand name"
                    : latest
                      ? `Latest version ${latest.version}`
                      : "Current default"}
              </p>
            </div>
          </div>
          <div className="brand-preview">
            <span className="brand-mark" aria-hidden="true">
              <span>+</span>
            </span>
            <strong data-testid="brand-preview">
              {preview || "Enter a brand name"}
            </strong>
          </div>
          <p className="config-note">
            {useParent
              ? "This version follows the organization name, including future changes."
              : "Preview changes take effect for staff after publication."}
          </p>
        </section>
      </div>
      {config.access === "draft" && (
        <section className="panel config-panel" aria-labelledby="draft-heading">
          <div className="panel-header">
            <div>
              <h2 id="draft-heading">Create a branding draft</h2>
              <p>Enter the name staff will see in the workspace.</p>
            </div>
          </div>
          <form
            className="config-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (valid)
                void change(
                  inherit
                    ? { inherit: true, expectedVersion }
                    : { brand: draft.trim(), expectedVersion },
                );
            }}
          >
            {config.branchId && (
              <label className="inherit-choice">
                <input
                  type="checkbox"
                  checked={inherit}
                  disabled={busy}
                  onChange={(event) => {
                    setInherit(event.target.checked);
                    setPreviewVersion(null);
                  }}
                />
                Use organization branding
              </label>
            )}
            <label htmlFor="brand-input">Brand name</label>
            <input
              id="brand-input"
              disabled={busy || inherit}
              value={inherit ? config.organizationBrand : draft}
              maxLength={60}
              required
              onChange={(event) => {
                setDraft(event.target.value);
                setPreviewVersion(null);
              }}
              aria-describedby="brand-help"
            />
            <p id="brand-help" className="config-note">
              1–60 characters. Angle brackets are not permitted.
            </p>
            {latest && latest.state !== "published" && (
              <p className="config-note">
                Saving replaces the pending version with a new draft.
              </p>
            )}
            <button
              className="button primary"
              disabled={busy || !valid}
              type="submit"
            >
              {busy ? "Saving…" : "Save draft"}
            </button>
          </form>
        </section>
      )}
      <section
        className="panel requests-panel config-history"
        aria-labelledby="config-history-heading"
      >
        <div className="panel-header request-header">
          <div>
            <h2 id="config-history-heading">Version history</h2>
            <p>Review branding changes for this scope.</p>
          </div>
        </div>
        {config.history.length === 0 ? (
          <div className="empty-state">
            <strong>No versions yet</strong>
            <p>New branding drafts will appear here.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Version</th>
                  <th scope="col">Brand name</th>
                  <th scope="col">State</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {config.history.map((revision) => {
                  const isLatest = revision.version === latest?.version;
                  const isActive = revision.version === activeVersion?.version;
                  return (
                    <tr key={revision.version}>
                      <td>
                        <strong>Version {revision.version}</strong>
                        {isLatest && <span>Latest version</span>}
                      </td>
                      <td className="config-brand-cell">
                        {revision.brand}
                        {revision.inherit && (
                          <span>Follows organization branding</span>
                        )}
                      </td>
                      <td>
                        <span
                          className={`status status-${revision.state === "published" ? "confirmed" : revision.state === "approved" ? "reviewing" : "requested"}`}
                        >
                          <span aria-hidden="true" />
                          {revision.state === "published"
                            ? "Published"
                            : revision.state === "approved"
                              ? "Approved"
                              : "Draft"}
                        </span>
                        {isActive && <span>Active version</span>}
                      </td>
                      <td>
                        <div className="version-actions">
                          <button
                            className="text-button"
                            aria-label={`Preview version ${revision.version}`}
                            onClick={() => setPreviewVersion(revision.version)}
                          >
                            Preview
                          </button>
                          {isLatest &&
                            config.access === "review" &&
                            revision.state === "draft" && (
                              <button
                                className="button primary"
                                disabled={busy}
                                onClick={() =>
                                  void change({
                                    version: revision.version,
                                    action: "approve",
                                  })
                                }
                              >
                                Approve version {revision.version}
                              </button>
                            )}
                          {isLatest &&
                            config.access === "review" &&
                            revision.state === "approved" && (
                              <button
                                className="button primary"
                                disabled={busy}
                                onClick={() =>
                                  void change({
                                    version: revision.version,
                                    action: "publish",
                                  })
                                }
                              >
                                Publish version {revision.version}
                              </button>
                            )}
                          {config.access === "draft" &&
                            revision.state === "published" && (
                              <button
                                className="button secondary"
                                disabled={busy}
                                onClick={() =>
                                  void change({
                                    restoreVersion: revision.version,
                                    expectedVersion,
                                  })
                                }
                              >
                                Restore version {revision.version}
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {config.access === "draft" &&
          config.history.some((revision) => revision.state === "published") && (
            <p className="history-note">
              Restoring a published version creates a new draft for review and
              approval.
            </p>
          )}
      </section>
    </div>
  );
}
