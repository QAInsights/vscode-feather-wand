import React from 'react';
import type { FeatherWandSettings } from '../../../daemon/types';
import { SettingRow } from './SettingRow';
import { SettingsPage } from './SettingsPage';
import { Switch } from './Switch';

interface GeneralSettingsProps {
  settings: FeatherWandSettings | null;
  onUpdate: (patch: Partial<FeatherWandSettings>) => void;
}

export const GeneralSettings: React.FC<GeneralSettingsProps> = ({ settings, onUpdate }) => (
  <SettingsPage title="General">
    {settings?.warning && (
      <div className="fw-banner fw-banner-warn">
        <span>{settings.warning}</span>
      </div>
    )}

    {!settings ? (
      <div className="fw-settings-loading">Loading settings…</div>
    ) : (
      <>
        <section className="fw-settings-group">
          <h2 className="fw-settings-group-heading">Agent</h2>
          <SettingRow
            id="setting-defaultReviewMode"
            label="Apply edits"
            description="Used for new chats."
            control={
              <select
                className="fw-select"
                value={settings.defaultReviewMode}
                aria-labelledby="setting-defaultReviewMode"
                onChange={(event) =>
                  onUpdate({
                    defaultReviewMode: event.target.value as FeatherWandSettings['defaultReviewMode'],
                  })
                }
              >
                <option value="review">After I review them</option>
                <option value="auto-edits">Automatically</option>
                <option value="full-auto">Automatically, and run tools without asking</option>
              </select>
            }
          />
        </section>

        <section className="fw-settings-group">
          <h2 className="fw-settings-group-heading">Chat</h2>
          <SettingRow
            id="setting-streamingEnabled"
            label="Show replies as they are written"
            description="Turn off if a proxy delays replies."
            control={
              <Switch
                checked={settings.streamingEnabled}
                labelId="setting-streamingEnabled"
                onChange={(streamingEnabled) => onUpdate({ streamingEnabled })}
              />
            }
          />
          <SettingRow
            id="setting-nextStepEnabled"
            label="Suggest my next message"
            description="Press Tab to accept."
            control={
              <Switch
                checked={settings.nextStepEnabled}
                labelId="setting-nextStepEnabled"
                onChange={(nextStepEnabled) => onUpdate({ nextStepEnabled })}
              />
            }
          />
          <SettingRow
            id="setting-sessionRestore"
            label="Reopen the last chat when I open a test plan"
            control={
              <Switch
                checked={settings.sessionRestore}
                labelId="setting-sessionRestore"
                onChange={(sessionRestore) => onUpdate({ sessionRestore })}
              />
            }
          />
        </section>

        <section className="fw-settings-group">
          <h2 className="fw-settings-group-heading">Accessibility</h2>
          <SettingRow
            id="setting-reduceMotion"
            label="Reduce motion"
            control={
              <Switch
                checked={settings.reduceMotion}
                labelId="setting-reduceMotion"
                onChange={(reduceMotion) => onUpdate({ reduceMotion })}
              />
            }
          />
        </section>

        <section className="fw-settings-group">
          <h2 className="fw-settings-group-heading">Privacy</h2>
          <SettingRow
            id="setting-telemetryEnabled"
            label="Share anonymous usage counts"
            description="Counts which features are used."
            control={
              <Switch
                checked={settings.telemetryEnabled}
                labelId="setting-telemetryEnabled"
                onChange={(telemetryEnabled) => onUpdate({ telemetryEnabled })}
              />
            }
          />
        </section>
      </>
    )}
  </SettingsPage>
);
