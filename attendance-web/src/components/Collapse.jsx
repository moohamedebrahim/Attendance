// import { useState } from 'react';

// // A card section that opens with a "+" button. It follows defaultOpen until the person opens or closes it himself.
// //   title      the heading
// //   hint       a small grey line under the heading (shown also when it is closed)
// //   badge      a number in a red bubble next to the heading (something waits for him)
// //   defaultOpen open when true (until he touches it)
// export default function Collapse({ title, hint, badge, defaultOpen = false, children }) {
//   const [manual, setManual] = useState(null);
//   const open = manual === null ? defaultOpen : manual;

//   return (
//     <>
//       <button type="button" className="fold-head" aria-expanded={open} onClick={() => setManual(!open)}>
//         <span>
//           <h2>
//             {title}
//             {badge > 0 && <span className="badge" style={{ marginInlineStart: 8, verticalAlign: 'middle' }}>{badge}</span>}
//           </h2>
//           {hint && <div className="fold-sub">{hint}</div>}
//         </span>
//         <span className="fold-icon" aria-hidden="true">+</span>
//       </button>
//       {open && <div className="fold-body">{children}</div>}
//     </>
//   );
// }