import { Button, Input } from './ui';
type Props = {
  id: string;
  value: string;
  onChange: (value: string) => void;
};

export default function NoticeDateTimeField({ id, value, onChange }: Props) {
  const [date = '', time = '00:00'] = value.split('T');
  const [hour = '00', minute = '00'] = time.split(':');
  return (
    <div
      className="notice-date-time"
      role="group"
      aria-labelledby={`${id}-label`}
    >
      <label htmlFor={id}>
        日付
        <Input
          id={id}
          type="date"
          value={date}
          onChange={(event) =>
            onChange(event.target.value ? `${event.target.value}T${time}` : '')
          }
        />
      </label>
      <label htmlFor={`${id}-hour`}>
        時
        <select
          id={`${id}-hour`}
          value={hour}
          disabled={!date}
          onChange={(event) =>
            onChange(`${date}T${event.target.value}:${minute}`)
          }
        >
          {Array.from({ length: 24 }, (_, index) =>
            String(index).padStart(2, '0'),
          ).map((number) => (
            <option key={number} value={number}>
              {number}時
            </option>
          ))}
        </select>
      </label>
      <label htmlFor={`${id}-minute`}>
        分
        <select
          id={`${id}-minute`}
          value={minute}
          disabled={!date}
          onChange={(event) =>
            onChange(`${date}T${hour}:${event.target.value}`)
          }
        >
          {Array.from({ length: 60 }, (_, index) =>
            String(index).padStart(2, '0'),
          ).map((number) => (
            <option key={number} value={number}>
              {number}分
            </option>
          ))}
        </select>
      </label>
      {value && (
        <Button type="button" onClick={() => onChange('')}>
          指定を解除
        </Button>
      )}
    </div>
  );
}
