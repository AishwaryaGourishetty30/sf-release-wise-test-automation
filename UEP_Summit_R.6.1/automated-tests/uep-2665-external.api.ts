import { AdvancementApi, PREFIX } from '../../UEP_Summit_R.6.0/automated-tests/advancement.api';
import { ORG } from '../../common/orgs';
import { CASES, EVENT_FIELDS, TZ, type DateCase, type Rule } from './test-data-2665';

/**
 * UEP-2665 test data: one throwaway "QAR6A" event per rule (standard external, keep-open external, close-days-before
 * external, inactive external, our own event) with one date per case in test-data-2665.ts, dated relative to now in
 * the dates' time zone. Built on the R.6.0 AdvancementApi, whose cleanup() deletes the events (and their dates).
 */

/**
 * Wall-clock date (YYYY-MM-DD) and time (HH:MM:00.000Z, the way Summit stores it) `hours` from now in `zone`.
 * With `notBeforeToday`, a moment before today comes back as today 00:01.
 */
export function wallClock(hours: number, zone: string = TZ.iana, notBeforeToday = false): { date: string; time: string } {
  if (notBeforeToday) {
    const today = wallClock(0, zone).date;
    const at = wallClock(hours, zone);
    return at.date < today ? { date: today, time: '00:01:00.000Z' } : at;
  }
  const at = new Date(Date.now() + hours * 3_600_000);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(at).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}:00.000Z` };
}

export interface CreatedDate {
  case: DateCase;
  instanceId: string;
  eventId: string;
  title: string;
  startDate: string;
}

export class ExternalEventsApi {
  private constructor(readonly adv: AdvancementApi) {}

  static async connect(): Promise<ExternalEventsApi> {
    return new ExternalEventsApi(await AdvancementApi.connect());
  }

  get sf() {
    return this.adv.sf;
  }

  /** Creates every event and date in CASES. Titles carry a run stamp so cards are unique on the list. */
  async createAll(): Promise<CreatedDate[]> {
    const stamp = Date.now().toString(36).slice(-5);
    const created: CreatedDate[] = [];
    const rules = [...new Set(CASES.map((c) => c.event))] as Rule[];
    for (const rule of rules) {
      const cases = CASES.filter((c) => c.event === rule);
      const starts = cases.map((c) => wallClock(c.startH, TZ.iana, true).date).sort();
      const ends = cases.map((c) => wallClock(c.endH).date).sort();
      const ev = await this.adv.createEvent(`2665 ${rule}`, {
        ...EVENT_FIELDS[rule],
        Start_Date__c: starts[0],
        End_Date__c: ends[ends.length - 1],
      });
      for (const c of cases) {
        const start = wallClock(c.startH, TZ.iana, true);
        const end = wallClock(c.endH);
        if (`${end.date}T${end.time}` <= `${start.date}T${start.time}`) {
          throw new Error(`${c.key}: too early in the day (${TZ.iana}) to build a date that started and ended today; rerun after 00:30.`);
        }
        const title = `${PREFIX} 2665 ${c.key} ${c.label} ${stamp}`;
        const instanceId = await this.adv.createInstance(ev.id, title, start.date, {
          Instance_Start_Date__c: start.date,
          Instance_Start_Time__c: start.time,
          Instance_End_Date__c: end.date,
          Instance_End_Time__c: end.time,
          Instance_Time_Zone__c: TZ.picklist,
          Capacity__c: c.capacity,
          Active_Status__c: c.active ?? 'Active',
        });
        created.push({ case: c, instanceId, eventId: ev.id, title, startDate: start.date });
      }
    }
    return created;
  }

  /** Root Summit site feed (SummitEventsFeed, @RestResource /summiteventsfeed/*) for one event. */
  feedUrl(eventId: string): string {
    const root = new URL('/', ORG.engageUrl).toString();
    return `${root}services/apexrest/summiteventsfeed?eventId=${eventId}&feedType=eventList`;
  }

  /** QAR6A 2665 events left in the org (should be 0 after cleanup). */
  async leftovers(): Promise<number> {
    return this.sf.count(`SELECT COUNT() FROM Summit_Events__c WHERE Name LIKE '${PREFIX} 2665 %'`);
  }

  async cleanup(): Promise<void> {
    await this.adv.cleanup();
  }

  async dispose(): Promise<void> {
    await this.adv.dispose();
  }
}

export interface FeedItem {
  ID: string;
  title_instance: string;
  eventClosed: boolean;
  className: string;
  eventUrl: string;
}
