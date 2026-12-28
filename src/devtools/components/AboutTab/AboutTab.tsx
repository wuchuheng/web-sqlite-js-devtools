import { FiExternalLink } from "react-icons/fi";

const repository = "https://github.com/wuchuheng/web-sqlite-js-devtools";
const email = "web-sqlite-js@wuchuheng.com";

function ExternalLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <FiExternalLink aria-hidden />
    </a>
  );
}

export const AboutTab = () => {
  const manifest = chrome.runtime.getManifest();
  return (
    <>
      <div className="db-about-intro">
        <img src="./img/logo.svg" width="48" height="48" alt="" />
        <div>
          <h3>Web SQLite DevTools</h3>
          <div>
            Version{" "}
            {import.meta.env.SQLITE_SDK
              || manifest.version_name
              || manifest.version}
          </div>
        </div>
      </div>
      <p>
        Inspect databases, run SQL and explore SQLite files in Chrome DevTools
        for apps built with web-sqlite-js.
      </p>
      <dl className="db-about-links">
        <div>
          <dt>Developer</dt>
          <dd>
            <ExternalLink href="https://github.com/wuchuheng">
              wuchuheng
            </ExternalLink>
          </dd>
        </div>
        <div>
          <dt>Email</dt>
          <dd>
            <a href={"mailto:" + email}>{email}</a>
          </dd>
        </div>
        <div>
          <dt>Source</dt>
          <dd>
            <ExternalLink href={repository}>GitHub repository</ExternalLink>
          </dd>
        </div>
        <div>
          <dt>Website</dt>
          <dd>
            <ExternalLink href="https://web-sqlite-js.wuchuheng.com/">
              Web SQLite
            </ExternalLink>
          </dd>
        </div>
        <div>
          <dt>License</dt>
          <dd>
            <ExternalLink href={repository + "/blob/main/LICENSE"}>
              MIT + NO CLAUDE (MITNC-1.0)
            </ExternalLink>{" "}
            · © 2025–present
          </dd>
        </div>
      </dl>
    </>
  );
};
