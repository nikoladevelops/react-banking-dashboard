export const inputClass =
  "w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/40 aria-[invalid=true]:border-red-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white";

export const readOnlyInputClass =
  "w-full cursor-default rounded-md border border-gray-200 bg-gray-100 px-3 py-2 text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300";

export const cardClass =
  "rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-custom-dark";

const base =
  "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50";

export const button = {
  primary: `${base} bg-blue-600 text-white hover:bg-blue-700`,
  secondary: `${base} border border-gray-300 text-gray-800 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-100 dark:hover:bg-gray-800`,
  danger: `${base} bg-red-600 text-white hover:bg-red-700`,
  // green-700, not 600: white text on green-600 is below the 4.5:1 contrast minimum.
  success: `${base} bg-green-700 text-white hover:bg-green-800`,
  ghost: `${base} px-2 py-1 text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-gray-800`,
  ghostDanger: `${base} px-2 py-1 text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-gray-800`,
};
