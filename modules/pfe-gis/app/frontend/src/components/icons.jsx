// Line icons, 20 × 20, drawn in the current text colour.
const PATHS = {
  subjects:
    'M4 4.5A1.5 1.5 0 0 1 5.5 3H15v14H5.5A1.5 1.5 0 0 1 4 15.5zM4 15.5A1.5 1.5 0 0 1 5.5 14H15M7.5 6.5h4',
  add: 'M10 4v12M4 10h12',
  catalog: 'M3.5 3.5h5v5h-5zM11.5 3.5h5v5h-5zM3.5 11.5h5v5h-5zM11.5 11.5h5v5h-5z',
  applications: 'M17 3 9 11M17 3l-5 14-3-6-6-3z',
  pfe: 'M2 8l8-4 8 4-8 4zM5.5 10v4c2.5 2 6.5 2 9 0v-4',
  review: 'M4 5.5l1.2 1.2L7.5 4.3M4 13.5l1.2 1.2 2.3-2.4M10.5 6H16.5M10.5 14h6',
  overview: 'M3.5 16.5h13M5.5 13.5v-4M10 13.5V4.5M14.5 13.5V7.5',
  report: 'M5 3h7l3.5 3.5V17H5zM12 3v3.5h3.5M7.5 10h5M7.5 13h5',
  history: 'M10 6v4l2.5 1.5M3.5 10a6.5 6.5 0 1 0 2-4.7L3.5 7M3.5 3.5V7H7',
  files:
    'M3 5.5A1.5 1.5 0 0 1 4.5 4h3.3l2 2h5.7A1.5 1.5 0 0 1 17 7.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5z',
  defense:
    'M4.5 4.5h11A1.5 1.5 0 0 1 17 6v9.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 15.5V6a1.5 1.5 0 0 1 1.5-1.5zM3 8.5h14M6.5 2.5v3M13.5 2.5v3',
  upload: 'M10 13V4M6.5 7.5 10 4l3.5 3.5M4 13v3h12v-3',
  download: 'M10 4v9M6.5 9.5 10 13l3.5-3.5M4 13v3h12v-3',
  waiting: 'M10 6v4l2.5 1.5M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14z',
  next: 'M8 4.5 13.5 10 8 15.5',
  search: 'M9 15A6 6 0 1 0 9 3a6 6 0 0 0 0 12zM13.5 13.5 17 17',
  check: 'M4.5 10.5l3.5 3.5 7.5-8',
  back: 'M12 4.5 6.5 10l5.5 5.5',
  down: 'M5 7.5l5 5 5-5',
  close: 'M5.5 5.5l9 9M14.5 5.5l-9 9',
  moon: 'M16.5 11.5A7 7 0 0 1 8.5 3.5a7 7 0 1 0 8 8z',
  sun: 'M10 13.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM10 1.8v1.7M10 16.5v1.7M18.2 10h-1.7M3.5 10H1.8M15.8 4.2l-1.2 1.2M5.4 14.6l-1.2 1.2M15.8 15.8l-1.2-1.2M5.4 5.4 4.2 4.2',
  signout: 'M8 3.5H4.5v13H8M12.5 6.5 16 10l-3.5 3.5M16 10H8',
};

export default function Icon({ name, className = 'size-[18px]' }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
