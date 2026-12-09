const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;
const ETHIOPIAN_EPOCH_JULIAN_DAY = 1724221;
const UNIX_EPOCH_JULIAN_DAY = 2440588;

export const ethiopianDateToGregorian = (
  value: string
): string | null => {
  const match = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(value);

  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (year < 1 || month < 1 || month > 13) {
    return null;
  }

  const maximumDay =
    month === 13 ? (year % 4 === 0 ? 6 : 5) : 30;

  if (day < 1 || day > maximumDay) {
    return null;
  }

  const daysSinceEpoch =
    365 * (year - 1) +
    Math.floor((year - 1) / 4) +
    30 * (month - 1) +
    day -
    1;
  const gregorianDate = new Date(
    (ETHIOPIAN_EPOCH_JULIAN_DAY +
      daysSinceEpoch -
      UNIX_EPOCH_JULIAN_DAY) *
      MILLISECONDS_PER_DAY
  );

  return gregorianDate.toISOString().slice(0, 10);
};

export const getEthiopiaCurrentDate = (
  now: Date = new Date()
): string => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Addis_Ababa",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value])
  );

  return `${values.year}-${values.month}-${values.day}`;
};

export const calculateAge = (
  dateOfBirth: string,
  currentDate: string
): number => {
  let age =
    Number(currentDate.slice(0, 4)) -
    Number(dateOfBirth.slice(0, 4));

  if (currentDate.slice(5, 10) < dateOfBirth.slice(5, 10)) {
    age--;
  }

  return age;
};
