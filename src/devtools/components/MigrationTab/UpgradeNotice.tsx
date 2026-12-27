import packageData from "../../../../package.json";

export const UpgradeNotice = ({ feature }: { feature: string }) => (
  <aside className="release-upgrade">
    <h3>Enable {feature} in your web app</h3>
    <p>
      The inspected page uses a version of web-sqlite-js without this feature.
      Try the following version in a test copy of your app.
    </p>
    <code>
      npm install --save-exact web-sqlite-js@
      {packageData.dependencies["web-sqlite-js"]}
    </code>
    <p>
      This version uses a new OPFS directory. Existing databases are not
      migrated. Back up your data before upgrading, then rebuild the app and
      reload the page.
    </p>
  </aside>
);
