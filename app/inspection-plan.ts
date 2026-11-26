export type ContainerCounts = { twenty: number; forty: number };

type PlanInput = {
  dischargedOn: string;
  startOn: string;
  remaining: ContainerCounts;
  dailyCapacity: number;
  skipFridays: boolean;
  overrides: Record<string, ContainerCounts>;
};

const dayMs = 86_400_000;
const hamadFreeDays = 7;
const total = ({ twenty, forty }: ContainerCounts) => twenty + forty;
const dateKey = (day: number) => new Date(day * dayMs).toISOString().slice(0, 10);

function dateNumber(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const day = Date.parse(value) / dayMs;
  return Number.isFinite(day) && dateKey(day) === value ? day : NaN;
}

export function nextCalendarDay(value: string) {
  const day = dateNumber(value);
  return Number.isFinite(day) ? dateKey(day + 1) : "";
}

export function calendarDaysUntil(today: string, target: string) {
  return dateNumber(target) - dateNumber(today);
}

export function hamadLastFreeDay(dischargedOn: string) {
  const discharge = dateNumber(dischargedOn);
  return Number.isFinite(discharge) ? dateKey(discharge + hamadFreeDays - 1) : "";
}

function takeContainers(remaining: ContainerCounts, capacity: number, override?: ContainerCounts) {
  const forty = Math.min(remaining.forty, override?.forty ?? capacity);
  const twenty = Math.min(remaining.twenty, override?.twenty ?? capacity - forty);
  return { twenty, forty };
}

const isFriday = (day: number) => new Date(day * dayMs).getUTCDay() === 5;

type PlanDay = {
  date: string;
  loads: ContainerCounts;
  remaining: ContainerCounts;
  fee: number;
  canInspect: boolean;
};

export function buildInspectionPlan(input: PlanInput) {
  const discharge = dateNumber(input.dischargedOn);
  const start = dateNumber(input.startOn);
  const lastFree = discharge + hamadFreeDays - 1;
  const { dailyCapacity, overrides, skipFridays } = input;
  const values = [input.remaining.twenty, input.remaining.forty, dailyCapacity];
  if (!Number.isFinite(discharge) || !Number.isFinite(start) || start < discharge ||
      values.some((value) => !Number.isSafeInteger(value) || value < 0) || dailyCapacity < 1) {
    return null;
  }

  const days: PlanDay[] = [];
  let remaining = { ...input.remaining };
  let fee = 0;
  let lateContainers = 0;
  // Keep the planner responsive if a typo creates an impractically large schedule.
  const maxRows = 366;
  const canInspectOn = (day: number) => day >= start && !(skipFridays && isFriday(day));

  for (let day = Math.min(start, lastFree + 1); total(remaining) > 0 && days.length < maxRows; day++) {
    const date = dateKey(day);
    const canInspect = canInspectOn(day);
    const loads = canInspect ? takeContainers(remaining, dailyCapacity, overrides[date]) : { twenty: 0, forty: 0 };
    const paidDay = day - lastFree;
    // Bill containers present at the start of a paid day, including those released that day.
    const dayFee = paidDay > 0 ? (remaining.twenty * 75 + remaining.forty * 150) * (paidDay > 5 ? 2 : 1) : 0;
    if (paidDay > 0) lateContainers += total(loads);
    fee += dayFee;
    remaining = { twenty: remaining.twenty - loads.twenty, forty: remaining.forty - loads.forty };
    days.push({ date, loads, remaining, fee: dayFee, canInspect });
  }

  // A trial only needs to examine the seven free days, even if the shipment finishes later.
  const finishesFree = (capacity: number) => {
    let balance = { ...input.remaining };
    for (let day = start; day <= lastFree && total(balance) > 0; day++) {
      if (!canInspectOn(day)) continue;
      const loads = takeContainers(balance, capacity, overrides[dateKey(day)]);
      balance = { twenty: balance.twenty - loads.twenty, forty: balance.forty - loads.forty };
    }
    return total(balance) === 0;
  };

  let minDailyCapacity = null;
  if (finishesFree(total(input.remaining))) {
    let low = 0;
    let high = total(input.remaining);
    while (low < high) {
      const midpoint = low + Math.floor((high - low) / 2);
      if (finishesFree(midpoint)) high = midpoint;
      else low = midpoint + 1;
    }
    minDailyCapacity = low;
  }

  return {
    days,
    lastFreeDay: dateKey(lastFree),
    finishDay: total(remaining) === 0 ? days.at(-1)?.date : undefined,
    fee,
    lateContainers,
    minDailyCapacity,
    truncated: total(remaining) > 0,
  };
}
