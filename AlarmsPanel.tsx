import React, {useState} from 'react';
import {Bell, BellRing, Plus, Trash2, Volume2} from 'lucide-react';
import {AlarmItem} from '../types/agent';

interface AlarmsPanelProps {
  alarms: AlarmItem[];
  onAddAlarm: (alarm: Omit<AlarmItem, 'id'>) => void;
  onToggleAlarm: (id: string) => void;
  onDeleteAlarm: (id: string) => void;
  onTestAlarm: (alarm: AlarmItem) => void;
}

export const AlarmsPanel: React.FC<AlarmsPanelProps> = ({
  alarms,
  onAddAlarm,
  onToggleAlarm,
  onDeleteAlarm,
  onTestAlarm,
}) => {
  const [time24h, setTime24h] = useState('06:30');
  const [label, setLabel] = useState('Morning Wake Up');
  const [repeatDaily, setRepeatDaily] = useState(true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!time24h) return;
    onAddAlarm({
      time24h,
      label: label.trim() || 'Personal Alarm',
      enabled: true,
      repeatDaily,
    });
    setLabel('Morning Wake Up');
  };

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Set Wake-Up Alarm
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Alarms ring with synthesized audio, browser notifications, and a spoken greeting—or ask by voice anytime.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Wake-Up Time
            </label>
            <input
              type="time"
              value={time24h}
              onChange={(e) => setTime24h(e.target.value)}
              className="font-mono-tabular min-h-[48px] w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xl font-semibold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              required
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Alarm Label / Spoken Reminder
            </label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. ফজর নামাজ ও মর্নিং ওয়ার্কআউট"
              className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-slate-700 dark:border-slate-700 dark:text-slate-200">
            <span>Repeat every day</span>
            <input
              type="checkbox"
              checked={repeatDaily}
              onChange={(e) => setRepeatDaily(e.target.checked)}
              className="h-4 w-4 accent-blue-600"
            />
          </label>

          <button
            type="submit"
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500"
          >
            <Plus className="h-4 w-4" />
            Save Alarm
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Scheduled Alarms
          </h2>
          <span className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
            {alarms.filter((a) => a.enabled).length} active · {alarms.length} total
          </span>
        </div>

        {alarms.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <Bell className="h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
              No alarms yet
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Add an alarm on the left or say “আমাকে সকাল ৭টায় ঘুম থেকে উঠিয়ে দিও”.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {alarms.map((alarm) => (
              <li key={alarm.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                <div>
                  <div className="flex items-baseline gap-3">
                    <span
                      className={`font-mono-tabular text-3xl font-bold ${
                        alarm.enabled
                          ? 'text-slate-900 dark:text-slate-100'
                          : 'text-slate-400 dark:text-slate-600'
                      }`}
                    >
                      {alarm.time24h}
                    </span>
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                      {alarm.label}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {alarm.repeatDaily ? 'Repeats daily' : 'One-time'} ·{' '}
                    {alarm.enabled ? 'Armed' : 'Paused'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onTestAlarm(alarm)}
                    title="Test alarm ring & voice wake-up"
                    className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Volume2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    Test Ring
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleAlarm(alarm.id)}
                    className={`flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                      alarm.enabled
                        ? 'bg-blue-600 text-white hover:bg-blue-500'
                        : 'border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <BellRing className="h-3.5 w-3.5" />
                    {alarm.enabled ? 'On' : 'Off'}
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteAlarm(alarm.id)}
                    aria-label={`Delete alarm ${alarm.time24h}`}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
