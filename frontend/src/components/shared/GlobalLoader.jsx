import { LoaderIcon } from "../../assets/accessIcons";

export default function GlobalLoader({ text = "Loading..." }) {
  return (
    <div className="global-loader-overlay">
     <LoaderIcon/>
      <span className="global-loader-text">{text}</span>
    </div>
  );
}
