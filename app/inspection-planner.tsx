"use client";

import { useState, type FormEvent } from "react";
import { CalendarClock, Pencil } from "lucide-react";
import { buildInspectionPlan, nextCalendarDay, type ContainerCounts } from "./inspection-plan";
import { formatShipmentDate, type Shipment } from "./shipments";

const money = new Intl.NumberFormat("en-QA", { style: "currency", currency: "QAR", maximumFractionDigits: 0 });
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" });

export function InspectionPlanner({ shipment }: { shipment: Shipment }) {
  const [dischargedOn, setDischargedOn] = useState(shipment.dischargedOn ?? "");
  const [startOn, setStartOn] = useState(nextCalendarDay(shipment.dischargedOn ?? ""));
  const [twenty, setTwenty] = useState(String(shipment.containerCounts?.twenty ?? ""));
  const [forty, setForty] = useState(String(shipment.containerCounts?.forty ?? ""));
  const [capacity, setCapacity] = useState("6");
  const [skipFridays, setSkipFridays] = useState(true);
  const [overrides, setOverrides] = useState<Record<string, ContainerCounts>>({});
  const [editingDate, setEditingDate] = useState("");
  const remaining = { twenty: Number(twenty), forty: Number(forty) };
  const hasCounts = twenty !== "" || forty !== "";
  const plan = hasCounts && buildInspectionPlan({
    dischargedOn, startOn, remaining, dailyCapacity: Number(capacity), skipFridays, overrides,
  });

  function saveOverride(event: FormEvent<HTMLFormElement>, date: string) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setOverrides({ ...overrides, [date]: { twenty: Number(form.get("twenty")), forty: Number(form.get("forty")) } });
    setEditingDate("");
  }

  function resetOverride(date: string) {
    const next = { ...overrides };
    delete next[date];
    setOverrides(next);
    setEditingDate("");
  }

  return (
    <section className="inspection-planner" aria-label="Hamad Port inspection plan">
      <p className="planner-intro"><CalendarClock size={18} aria-hidden="true" /> Hamad Port · Temporary estimate</p>
      <div className="planner-inputs">
        <label>Discharge date
          <input type="date" value={dischargedOn} onChange={(event) => {
            const date = event.target.value;
            if (!startOn || startOn === nextCalendarDay(dischargedOn) || startOn < date) {
              setStartOn(nextCalendarDay(date));
            }
            setDischargedOn(date);
          }} />
        </label>
        <label>First inspection day
          <input type="date" min={dischargedOn} value={startOn} onChange={(event) => setStartOn(event.target.value)} />
        </label>
        <label>Remaining 20 ft
          <input type="number" min="0" step="1" value={twenty} onChange={(event) => setTwenty(event.target.value)} />
        </label>
        <label>Remaining 40 ft
          <input type="number" min="0" step="1" value={forty} onChange={(event) => setForty(event.target.value)} />
        </label>
        <label>Default containers per day
          <input type="number" min="1" step="1" value={capacity} onChange={(event) => setCapacity(event.target.value)} />
        </label>
        <label className="planner-checkbox">
          <input type="checkbox" checked={skipFridays} onChange={(event) => setSkipFridays(event.target.checked)} />
          Skip Friday inspections
        </label>
      </div>

      {!plan ? (
        <p className="planner-note">Enter the discharge date, first inspection day on or after discharge, remaining counts and a positive daily capacity.</p>
      ) : (
        <>
          <div className="planner-results" aria-live="polite">
            <div><span>Last Free Day</span><strong>{formatShipmentDate(plan.lastFreeDay)}</strong></div>
            <div><span>Expected finish</span><strong>{plan.finishDay ? formatShipmentDate(plan.finishDay) : plan.truncated ? "Beyond shown plan" : "No containers remaining"}</strong></div>
            <div><span>Remaining after free days</span><strong>{plan.truncated ? "—" : plan.lateContainers}</strong></div>
            <div><span>{plan.truncated ? "Fees shown so far" : "Estimated storage fees"}</span><strong>{money.format(plan.fee)}</strong></div>
          </div>
          <p className="planner-note">
            {plan.minDailyCapacity === null
              ? "The remaining containers cannot fit in the available free days with these exceptions."
              : `Minimum default capacity to finish within free days: ${plan.minDailyCapacity} per day.`}
            {plan.truncated && " The preview shows up to 366 calendar days."}
          </p>
          {plan.days.length > 0 && (
            <>
              <p className="planner-note">Default loading prioritises 40 ft containers. Use <strong>Edit day</strong> to set a different size mix or capacity.</p>
              <ul className="planner-days" aria-label="Daily inspection schedule">
                {plan.days.map((day) => {
                  const dayName = `${weekday.format(new Date(day.date))} · ${formatShipmentDate(day.date)}`;
                  return (
                    <li key={day.date} className="planner-day">
                      <div className="planner-day-top">
                        <div><strong>{dayName}</strong><span>{day.canInspect ? overrides[day.date] ? "Custom plan" : "Inspection day" : "No inspection"}</span></div>
                        <strong className={day.fee > 0 ? "planner-fee" : undefined}>{money.format(day.fee)}</strong>
                      </div>
                      <div className="planner-day-bottom">
                        <span>Load <strong>{day.loads.twenty}</strong> × 20 ft · <strong>{day.loads.forty}</strong> × 40 ft</span>
                        <span>Remaining <strong>{day.remaining.twenty}</strong> × 20 ft · <strong>{day.remaining.forty}</strong> × 40 ft</span>
                        {day.canInspect && editingDate !== day.date && (
                          <button className="detail-button planner-edit" type="button" onClick={() => setEditingDate(day.date)}
                            aria-label={`Edit day ${formatShipmentDate(day.date)}`}><Pencil size={15} aria-hidden="true" /> Edit day</button>
                        )}
                      </div>
                      {day.canInspect && editingDate === day.date && (
                        <form className="planner-day-edit" onSubmit={(event) => saveOverride(event, day.date)}>
                          <label>Load 20 ft<input type="number" min="0" step="1" required name="twenty" defaultValue={overrides[day.date]?.twenty ?? day.loads.twenty} /></label>
                          <label>Load 40 ft<input type="number" min="0" step="1" required name="forty" defaultValue={overrides[day.date]?.forty ?? day.loads.forty} /></label>
                          <div className="planner-buttons">
                            <button className="detail-button" type="button" onClick={() => resetOverride(day.date)}>Use default</button>
                            <button className="detail-button save-eta" type="submit">Apply</button>
                          </div>
                        </form>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
