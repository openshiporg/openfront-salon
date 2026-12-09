import React from 'react';
import { fieldLabelClass, inputClass } from '@/features/platform/components/pill';

/** What the owner types about their own salon before setup runs. It becomes the first location and the storefront contact details. */
export type SalonDetails = {
  name: string;
  address: string;
  city: string;
  state: string;
  zipCode: string;
  phone: string;
  email: string;
  timezone: string;
};

const REQUIRED: Array<keyof SalonDetails> = ['name', 'address', 'city', 'state', 'zipCode', 'timezone'];

function browserTimeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; }
}

function timeZones(current: string) {
  let zones: string[] = [];
  try { zones = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone') || []; } catch { zones = []; }
  if (!zones.length) zones = ['America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York', 'America/Phoenix', 'America/Anchorage', 'Pacific/Honolulu', 'Europe/London', 'UTC'];
  return current && !zones.includes(current) ? [current, ...zones] : zones;
}

/** Values from a seed's salonInfo; anything the seed leaves empty keeps what was already typed. */
export function salonDetailsFromSeed(info: any, typed?: SalonDetails): SalonDetails {
  const pick = (key: keyof SalonDetails, fallback = '') => {
    const value = typeof info?.[key] === 'string' ? info[key].trim() : '';
    return value || typed?.[key] || fallback;
  };
  return {
    name: pick('name'),
    address: pick('address'),
    city: pick('city'),
    state: pick('state'),
    zipCode: pick('zipCode'),
    phone: pick('phone'),
    email: pick('email'),
    timezone: typed?.timezone || browserTimeZone() || pick('timezone', 'America/Los_Angeles'),
  };
}

export function salonDetailsReady(value: SalonDetails) {
  return REQUIRED.every((key) => value[key].trim().length > 0);
}

export function SalonDetailsFields({ value, onChange }: { value: SalonDetails; onChange: (next: SalonDetails) => void }) {
  const field = (key: keyof SalonDetails, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}, wide = false) => (
    <label className={`${fieldLabelClass} ${wide ? 'sm:col-span-2' : ''}`}>
      <span>{label}{REQUIRED.includes(key) ? null : <span className="font-normal"> · optional</span>}</span>
      <input
        className={inputClass}
        name={`salon-${key}`}
        value={value[key]}
        maxLength={key === 'name' ? 120 : 200}
        required={REQUIRED.includes(key)}
        onChange={(event) => onChange({ ...value, [key]: event.target.value })}
        {...extra}
      />
    </label>
  );

  return (
    <fieldset className="mb-6 min-w-0 rounded-[6px] border p-3 sm:p-4">
      <legend className="px-1 text-sm font-medium text-foreground">Your salon</legend>
      <p className="mb-3 text-xs text-muted-foreground">
        Clients see these on your site, bookings and receipts. You can change them later under Staff &amp; locations.
      </p>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        {field('name', 'Salon name', { autoComplete: 'organization' }, true)}
        {field('address', 'Street address', { autoComplete: 'street-address' }, true)}
        {field('city', 'City', { autoComplete: 'address-level2' })}
        {field('state', 'State / region', { autoComplete: 'address-level1' })}
        {field('zipCode', 'Postal code', { autoComplete: 'postal-code' })}
        <label className={fieldLabelClass}>
          <span>Time zone</span>
          <select className={inputClass} name="salon-timezone" value={value.timezone} required onChange={(event) => onChange({ ...value, timezone: event.target.value })}>
            {timeZones(value.timezone).map((zone) => <option key={zone} value={zone}>{zone.replaceAll('_', ' ')}</option>)}
          </select>
        </label>
        {field('phone', 'Phone', { type: 'tel', inputMode: 'tel', autoComplete: 'tel' })}
        {field('email', 'Email', { type: 'email', inputMode: 'email', autoComplete: 'email' })}
      </div>
    </fieldset>
  );
}
