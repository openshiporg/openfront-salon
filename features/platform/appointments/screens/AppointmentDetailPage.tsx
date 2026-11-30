import { notFound } from 'next/navigation';
import { CalendarClock, CreditCard, FileText, Layers, Package, ReceiptText, Scissors, UserRound, WalletCards } from 'lucide-react';
import { ActionForm } from '../../components/ActionForm';
import { recordDeposit, transitionSegment } from '../actions/appointmentWork';
import { AppointmentRescheduleForm } from './AppointmentRescheduleForm';
import { AppointmentActions } from './AppointmentActions';
import { RefundDepositButton } from '../components/RefundDepositButton';
import { CheckDepositButton } from '../components/CheckDepositButton';
import { depositRefundState, pendingOnlineDeposit, refundableDeposit } from '../lib/depositRefund';
import { paymentSessionRows, type SessionRow } from '../lib/paymentSessionRows';
import { lifecycleGates } from '../lib/lifecycleGates';
import { appointmentContact } from '../../lib/appointmentContact';
import { formatSalonDateTime } from '@/features/lib/formatSalonDateTime';
import { getAppointmentDetail, type AppointmentDetail } from '../actions/appointmentDetail';
import {
  appointmentLabel,
  appointmentTone,
  Avatar,
  Fact,
  Notice,
  PageHeader,
  Panel,
  PillLink,
  PlatformPage,
  TitleStatus,
  Track,
  usd,
  labelize,
  inputClass,
  StatusDot,
} from '../../components/salon-ui';
import { formatPhone, phoneHref } from '@/features/lib/phone';

interface PageProps { params: Promise<{ id: string }> }

const segmentTone: Record<string, 'zinc' | 'blue' | 'emerald' | 'amber'> = { planned: 'zinc', started: 'blue', completed: 'emerald', skipped: 'amber' };

function stamp(value?: string | null, timeZone?: string | null) {
  return value ? new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: timeZone || undefined }) : 'Not recorded';
}
/** Latest time the appointment moved into `status`, from its transition history. */
function transitionAt(metadata: unknown, status: string) {
  const history = metadata && typeof metadata === 'object' && Array.isArray((metadata as { transitionHistory?: unknown }).transitionHistory) ? (metadata as { transitionHistory: Array<{ to?: string; at?: string }> }).transitionHistory : [];
  return [...history].reverse().find((entry) => entry?.to === status)?.at || null;
}
function title(appointment: AppointmentDetail) { return appointment.services.map((service) => service.name).filter(Boolean).join(' · ') || appointment.lineItems.map((line) => line.serviceTitle).filter(Boolean).join(' · ') || 'Appointment'; }

export async function AppointmentDetailPage({ params }: PageProps) {
  const { id } = await params;
  const data = await getAppointmentDetail(id);
  if (!data.appointment) notFound();
  const { appointment, paymentBoundary, commissions, inventory, care, capabilities, depositSessions } = data;
  const careAlerts = [care?.allergies ? `Allergies: ${care.allergies}` : '', care?.skinSensitivities ? `Sensitivities: ${care.skinSensitivities}` : ''].filter(Boolean);
  const needsPatchTest = appointment.services.some((service) => service.requiresPatchTest);
  const contact = appointmentContact(appointment);
  const hasCheckout = Boolean(paymentBoundary?.payments.length || paymentBoundary?.sessions.length || paymentBoundary?.transactions.length);
  const status = appointment.status || '';
  const appliedAtCheckout = Boolean(paymentBoundary?.transactions.length);
  // How the deposit was paid is the same for every role; only the refund button depends on refund access.
  const onlineDeposit = refundableDeposit(depositSessions, { hasCheckout: appliedAtCheckout });
  const cardDeposit = capabilities.refunds ? onlineDeposit : null;
  const depositRefund = depositRefundState(depositSessions);
  const openOnlineDeposit = capabilities.payments && !appointment.depositPaid ? pendingOnlineDeposit(depositSessions) : null;
  // The Deposit card shows the deposit whenever one is due, so Payment lists everything else.
  const depositCardShown = capabilities.payments && Number(appointment.depositAmount || 0) > 0;
  const sessionRows = paymentSessionRows(paymentBoundary?.sessions, paymentBoundary?.payments.map((payment) => payment.id), { depositShownElsewhere: depositCardShown });
  const paymentShown = Boolean(paymentBoundary?.payments.length || sessionRows.length || paymentBoundary?.transactions.length);
  const canReschedule = capabilities.appointments && appointment.startTime && ['pending', 'confirmed'].includes(status);

  return (
    <PlatformPage breadcrumbs={[{ type: 'link', label: 'Appointments', href: '/platform/appointments' }, { type: 'page', label: contact.name }]}>
      <PageHeader
        title={contact.name}
        status={<TitleStatus tone={appointmentTone[status] || 'zinc'}>{appointmentLabel[status] || status || 'Unknown status'}</TitleStatus>}
        meta={<>
          <span className="inline-flex items-center gap-1.5"><CalendarClock className="size-4" />{appointment.startTime ? formatSalonDateTime(appointment.startTime, appointment.location?.timezone) : 'Not scheduled'}</span>
          <span>{appointment.duration || 0} min</span>
          <span>{appointment.location?.name || 'Location not assigned'}</span>
          {appointment.depositAmount && depositRefund && !appointment.depositPaid ? <span className="inline-flex items-center gap-1.5"><StatusDot tone="zinc" />Deposit refunded {usd(depositRefund.refunded)}</span>
            : appointment.depositAmount && (appointment.depositPaid || !['cancelled', 'no_show', 'completed'].includes(status)) ? <span className={appointment.depositPaid ? 'inline-flex items-center gap-1.5' : 'inline-flex items-center gap-1.5 font-medium text-amber-800 dark:text-amber-300'}><StatusDot tone={appointment.depositPaid ? 'emerald' : 'amber'} />{appointment.depositPaid ? 'Deposit paid' : 'Deposit due'} {usd(appointment.depositAmount)}</span> : null}
          {appointment.services.some((service) => service.requiresConsultation) ? <span className="inline-flex items-center gap-1.5 text-sky-800 dark:text-sky-300"><StatusDot tone="sky" />Consultation required</span> : null}
        </>}
        actions={capabilities.payments && !['cancelled', 'no_show'].includes(status) && (hasCheckout || status !== 'completed') ? <Track><PillLink href={`/dashboard/platform/checkout/${appointment.id}`} variant="primary"><CreditCard />{hasCheckout ? 'Review checkout' : 'Start checkout'}</PillLink></Track> : null}
      />

      {careAlerts.length || needsPatchTest ? (
        <Notice tone="rose" title={careAlerts.length ? 'Care alert' : 'Patch test required'}>
          {[...careAlerts, needsPatchTest ? 'This service requires a patch test' : ''].filter(Boolean).join(' · ')}
        </Notice>
      ) : null}

      {capabilities.appointments ? <AppointmentActions id={appointment.id} status={status} cancellationReason="Cancelled from appointment detail" label={`${contact.name} · ${appointment.startTime ? formatSalonDateTime(appointment.startTime, appointment.location?.timezone) : 'not scheduled'}`} gates={lifecycleGates(appointment.startTime, appointment.location?.timezone)} /> : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 content-start gap-5">
          <Panel title={title(appointment)} icon={Scissors} padded={false}>
            {appointment.lineItems.length > 0 ? (
              <div className="relative overflow-x-auto">
                <table className="w-full min-w-[30rem] text-sm">
                  <thead className="text-left text-xs text-muted-foreground"><tr className="border-b"><th className="px-5 py-2.5 font-medium">Service</th><th className="px-5 py-2.5 font-medium">Stylist</th><th className="px-5 py-2.5 text-right font-medium">Price</th></tr></thead>
                  <tbody className="divide-y">{appointment.lineItems.map((line) => <tr key={line.id}><td className="px-5 py-3 font-medium">{line.serviceTitle || line.service?.name || 'Service'}</td><td className="px-5 py-3 text-muted-foreground">{line.staff?.user?.name || 'Unassigned'}</td><td className="px-5 py-3 text-right tabular-nums">{usd(line.price)}</td></tr>)}</tbody>
                </table>
              </div>
            ) : appointment.services.length ? (
              <ul className="divide-y">{appointment.services.map((service) => <li key={service.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm"><span className="font-medium">{service.name || 'Service'}</span><span className="tabular-nums text-muted-foreground">{service.baseDuration || 0} min · {usd(service.basePrice)}</span></li>)}</ul>
            ) : <p className="p-5 text-sm text-muted-foreground">No services on this appointment.</p>}
          </Panel>

          {canReschedule ? <Panel title="Reschedule" icon={CalendarClock}><AppointmentRescheduleForm id={appointment.id} startTime={appointment.startTime!} timeZone={appointment.location?.timezone} slot={{ stylistId: appointment.stylist?.id, locationId: appointment.location?.id, serviceId: appointment.services[0]?.id, duration: appointment.duration }} /></Panel> : null}

          {appointment.segments.length > 1 || (appointment.segments.length && status === 'in_progress') ? (
            <Panel title="Steps" icon={Layers} padded={false}>
              <ul className="divide-y">
                {appointment.segments.map((segment) => (
                  <li key={segment.id} className="grid gap-2 px-4 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center md:px-5">
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="font-medium">{labelize(segment.type)} · {segment.durationMinutes} min</span><TitleStatus tone={segmentTone[segment.status] || 'zinc'}>{labelize(segment.status)}</TitleStatus></span>
                      <span className="block truncate text-xs text-muted-foreground">{stamp(segment.plannedStart, appointment.location?.timezone)} · {[segment.lineItem?.serviceTitle, segment.practitioner?.user?.name, segment.resource?.name].filter(Boolean).join(' · ')}</span>
                    </span>
                    {capabilities.appointments && status === 'in_progress' && (segment.status === 'planned' || segment.status === 'started') ? (
                      <div className="flex flex-wrap gap-2">
                        <ActionForm action={transitionSegment} submitLabel={segment.status === 'planned' ? 'Start' : 'Complete'} className="contents">
                          <input type="hidden" name="appointmentId" value={appointment.id} /><input type="hidden" name="segmentId" value={segment.id} /><input type="hidden" name="status" value={segment.status === 'planned' ? 'started' : 'completed'} />
                        </ActionForm>
                        <ActionForm action={transitionSegment} submitLabel="Skip" variant="raised" confirm="Confirm skip" className="contents">
                          <input type="hidden" name="appointmentId" value={appointment.id} /><input type="hidden" name="segmentId" value={segment.id} /><input type="hidden" name="status" value="skipped" />
                        </ActionForm>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          {capabilities.payments && Number(appointment.depositAmount || 0) > 0 ? (
            <Panel title="Deposit" icon={CreditCard}>
              {depositRefund && !appointment.depositPaid ? (
                <p className="text-sm"><TitleStatus tone={depositRefund.tone === 'refunded' ? 'zinc' : 'amber'}>{depositRefund.tone === 'refunded' ? 'Refunded' : 'Partly refunded'}</TitleStatus> <span className="ml-2 tabular-nums">{usd(depositRefund.refunded)}</span> · back to the card</p>
              ) : appointment.depositPaid ? (
                <div className="grid gap-3">
                  <p className="text-sm"><TitleStatus tone="emerald">Paid</TitleStatus> <span className="ml-2 tabular-nums">{usd(appointment.depositAmount)}</span>{onlineDeposit ? ' · paid by card online' : appliedAtCheckout ? ' · applied at checkout' : ''}{depositRefund ? <span className="text-muted-foreground"> · {usd(depositRefund.refunded)} refunded</span> : null}</p>
                  {cardDeposit ? <RefundDepositButton paymentSessionId={cardDeposit.id} appointmentId={appointment.id} amountLabel={usd(cardDeposit.remaining)} client={contact.name} /> : null}
                </div>
              ) : !['pending', 'confirmed'].includes(status) ? <p className="text-sm text-muted-foreground">Deposit of {usd(appointment.depositAmount)} not collected.</p> : (
                <div className="grid gap-4">
                {openOnlineDeposit ? <CheckDepositButton paymentSessionId={openOnlineDeposit.id} appointmentId={appointment.id} amountLabel={usd(appointment.depositAmount)} /> : null}
                <ActionForm action={recordDeposit} submitLabel={`Record ${usd(appointment.depositAmount)} deposit`} pendingLabel="Recording…" className="flex flex-wrap items-end gap-3">
                  <input type="hidden" name="appointmentId" value={appointment.id} />
                  <input type="hidden" name="idempotencyKey" value={`desk-deposit:${appointment.id}`} />
                  <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">Paid by<select name="paymentMethod" required defaultValue="" className={inputClass}><option value="" disabled>Choose tender</option><option value="credit_card">Card · external terminal</option><option value="cash">Cash</option></select></label>
                </ActionForm>
                </div>
              )}
            </Panel>
          ) : null}

          <Panel title="Payment" icon={WalletCards}>
            {!capabilities.payments ? <p className="text-sm text-muted-foreground">You don&apos;t have access to payments.</p> : !paymentShown ? <p className="text-sm text-muted-foreground">Checkout not started.</p> : <PaymentBoundary boundary={paymentBoundary!} sessionRows={sessionRows} timeZone={appointment.location?.timezone} />}
          </Panel>

          {capabilities.commissions && commissions ? (
            <Panel title="Commissions" icon={ReceiptText} padded={false}>
              {commissions.length ? <ul className="divide-y">{commissions.map((commission) => <li key={commission.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm"><span className="min-w-0">{commission.service?.name || 'Service'} <span className="text-muted-foreground">· {commission.stylist?.user?.name || 'Unassigned'}</span></span><span className="inline-flex items-center gap-3"><TitleStatus tone={commission.isPaid ? 'emerald' : 'amber'}>{commission.isPaid ? 'Paid' : 'Unpaid'}</TitleStatus><span className="font-medium tabular-nums">{usd(commission.commissionAmount)}</span></span></li>)}</ul> : <p className="p-5 text-sm text-muted-foreground">No commissions for this appointment.</p>}
            </Panel>
          ) : null}

          {capabilities.inventory && inventory ? (
            <Panel title="Retail sold" icon={Package} padded={false}>
              {inventory.length ? <ul className="divide-y">{inventory.map((movement) => <li key={movement.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm"><span className="min-w-0">{movement.product?.name || 'Product'} <span className="text-muted-foreground">· {labelize(movement.type) || 'Movement'}</span><span className="block text-xs text-muted-foreground">{movement.reason || 'No reason recorded'}</span></span><span className="tabular-nums">{movement.delta && movement.delta > 0 ? '+' : ''}{movement.delta || 0} <span className="text-xs text-muted-foreground">({movement.balanceBefore || 0} → {movement.balanceAfter || 0})</span></span></li>)}</ul> : <p className="p-5 text-sm text-muted-foreground">No retail items sold with this appointment.</p>}
            </Panel>
          ) : null}
        </div>

        <aside className="grid min-w-0 content-start gap-5">
          <Panel title="Client" icon={UserRound}>
            <div className="flex items-center gap-3"><Avatar name={contact.name} /><div className="min-w-0"><div className="truncate font-medium">{contact.name}</div><div className="truncate text-sm text-muted-foreground">{contact.email || 'No email recorded'}</div></div></div>
            {contact.phone ? <a href={phoneHref(contact.phone) || undefined} className="mt-3 block text-sm font-medium tabular-nums underline-offset-4 hover:underline">{formatPhone(contact.phone)}</a> : null}
            <dl className="mt-4 grid grid-cols-2 gap-3"><Fact label="Visits">{String(appointment.client?.totalVisits || 0)}</Fact><Fact label="Lifetime value">{usd(appointment.client?.lifetimeValue)}</Fact></dl>
            {care ? (
              <dl className="mt-4 grid gap-3 border-t pt-4">
                <Fact label="Allergies">{care.allergies || 'None recorded'}</Fact>
                <Fact label="Skin sensitivities">{care.skinSensitivities || 'None recorded'}</Fact>
                <Fact label="Hair">{[labelize(care.hairType), labelize(care.hairTexture)].filter(Boolean).join(' · ') || '—'}</Fact>
                {care.colorFormulas[0] ? (
                  <div className="min-w-0"><dt className="text-xs text-muted-foreground">Last formula</dt><dd className="mt-0.5 text-sm"><span className="font-medium">{care.colorFormulas[0].formulaName}</span>{care.colorFormulas[0].processingTime ? ` · ${care.colorFormulas[0].processingTime} min` : ''}{care.colorFormulas[0].products ? <span className="block whitespace-pre-line text-muted-foreground">{care.colorFormulas[0].products}{care.colorFormulas[0].measurements ? ` · ${care.colorFormulas[0].measurements}` : ''}</span> : null}</dd></div>
                ) : null}
              </dl>
            ) : null}
            {appointment.client?.id ? <a href={`/dashboard/platform/clients/${appointment.client.id}`} className="mt-4 block text-sm font-medium underline-offset-4 hover:underline">Client profile</a> : null}
          </Panel>
          <Panel title="Stylist & station" icon={Scissors}>
            <div className="flex items-center gap-3"><Avatar name={appointment.stylist?.user?.name} /><div className="min-w-0"><div className="truncate font-medium">{appointment.stylist?.user?.name || 'No stylist assigned'}</div><div className="truncate text-sm text-muted-foreground">{appointment.stylist?.tier ? `${labelize(appointment.stylist.tier)} tier` : 'No tier recorded'}{appointment.resource?.name ? ` · ${appointment.resource.name}` : ''}</div></div></div>
          </Panel>
          <Panel title="Notes" icon={FileText}>
            <div className="grid gap-3">
              {appointment.clientNotes ? <Note label="Client note" value={appointment.clientNotes} /> : null}
              {appointment.internalNotes ? <Note label="Internal note" value={appointment.internalNotes} /> : null}
              {appointment.notes ? <Note label="Visit note" value={appointment.notes} /> : null}
              {!appointment.notes && !appointment.clientNotes && !appointment.internalNotes ? <p className="text-sm text-muted-foreground">No notes recorded.</p> : null}
            </div>
          </Panel>
          <Panel title="Lifecycle" icon={CalendarClock}>
            <dl className="grid gap-3">
              <Fact label="Booked">{stamp(appointment.bookedAt, appointment.location?.timezone)}</Fact>
              <Fact label="Confirmed">{stamp(appointment.confirmedAt || transitionAt(appointment.metadata, 'confirmed'), appointment.location?.timezone)}</Fact>
              {transitionAt(appointment.metadata, 'in_progress') ? <Fact label="Checked in">{stamp(transitionAt(appointment.metadata, 'in_progress'), appointment.location?.timezone)}</Fact> : null}
              {transitionAt(appointment.metadata, 'completed') || status === 'completed' ? <Fact label="Completed">{stamp(transitionAt(appointment.metadata, 'completed'), appointment.location?.timezone)}</Fact> : null}
              {status === 'no_show' ? <Fact label="No-show">{stamp(transitionAt(appointment.metadata, 'no_show'), appointment.location?.timezone)}</Fact> : null}
              {status === 'cancelled' ? <Fact label="Cancelled">{stamp(appointment.cancelledAt, appointment.location?.timezone)}</Fact> : null}
            </dl>
            {appointment.cancellationReason ? <div className="mt-3"><Note label="Reason" value={appointment.cancellationReason} /></div> : null}
          </Panel>
        </aside>
      </div>
    </PlatformPage>
  );
}

function PaymentBoundary({ boundary, sessionRows, timeZone }: { boundary: NonNullable<Awaited<ReturnType<typeof getAppointmentDetail>>['paymentBoundary']>; sessionRows: SessionRow[]; timeZone?: string | null }) {
  return (
    <div className="grid gap-3">
      {boundary.payments.map((payment) => (
        <div key={payment.id} className="rounded-[6px] border p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2"><TitleStatus tone={payment.status === 'completed' ? 'emerald' : 'amber'}>{labelize(payment.status) || 'Payment'} · {labelize(payment.paymentMethod) || 'Method not recorded'}</TitleStatus><span className="font-semibold tabular-nums">{usd(payment.totalAmount)}</span></div>
          <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5"><Fact label="Subtotal">{usd(payment.subtotal)}</Fact><Fact label="Discount">{payment.discount ? `−${usd(payment.discount)}` : usd(0)}</Fact><Fact label="Tax">{usd(payment.tax)}</Fact><Fact label="Tip">{usd(payment.tip)}</Fact><Fact label="Refunded">{usd(payment.refundedAmount)}</Fact></dl>
          {payment.cardLast4 ? <p className="mt-2 text-xs text-muted-foreground">{payment.cardBrand || 'Card'} ending {payment.cardLast4}</p> : null}
        </div>
      ))}
      {boundary.transactions.map((transaction) => (
        <div key={transaction.id} className="rounded-[6px] border p-3 text-sm">
          <div className="font-medium">Ticket · {labelize(transaction.status) || 'Open'} · {labelize(transaction.paymentStatus) || 'Payment pending'}</div>
          {transaction.lineItems.map((line) => <div key={line.id} className="mt-2 flex justify-between gap-2 text-muted-foreground"><span>{line.service?.name || line.product?.name || line.itemType || 'Line item'} × {line.quantity || 1}</span><span className="tabular-nums">{usd((line.unitPrice || 0) * (line.quantity || 1) - (line.discount || 0))}</span></div>)}
        </div>
      ))}
      {sessionRows.map((row) => (
        <div key={row.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-[6px] border p-3 text-sm">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <TitleStatus tone={row.tone}>{row.status}</TitleStatus>
            <span className="text-muted-foreground">{row.purpose} · {row.provider}{row.at ? ` · ${formatSalonDateTime(row.at, timeZone)}` : ''}</span>
          </div>
          <span className="font-semibold tabular-nums">{usd(row.amount)}{row.refunded && row.refunded < row.amount ? <span className="ml-1.5 font-normal text-muted-foreground">{usd(row.refunded)} refunded</span> : null}</span>
        </div>
      ))}
    </div>
  );
}

function Note({ label, value }: { label: string; value: string }) {
  return <div><div className="text-xs font-medium text-muted-foreground">{label}</div><p className="mt-0.5 whitespace-pre-wrap text-sm">{value}</p></div>;
}

export default AppointmentDetailPage;
