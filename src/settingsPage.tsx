export const CodeReviewSettingsPage = () => {
  return `
<div style="padding: 1rem; max-width: 800px;">
  <h2 style="margin-top: 0;">Code Review Settings</h2>
  
  <div style="margin-bottom: 1.5rem;">
    <h3>General</h3>
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 1rem;">
      <label style="display: flex; align-items: center; gap: 0.5rem;">
        <input type="checkbox" />
        Enable code review agent
      </label>
      <label style="display: flex; align-items: center; gap: 0.5rem;">
        <input type="checkbox" />
        Automatically review changes
      </label>
      <label style="display: flex; align-items: center; gap: 0.5rem;">
        <input type="checkbox" />
        Automatic testing
      </label>
      <label style="display: flex; align-items: center; gap: 0.5rem;">
        <input type="checkbox" />
        Security scanning
      </label>
      <label style="display: flex; align-items: center; gap: 0.5rem;">
        <input type="checkbox" />
        Local-only inference
      </label>
      <label style="display: flex; align-items: center; gap: 0.5rem;">
        <input type="checkbox" />
        Sequential model loading
      </label>
    </div>
  </div>
</div>
`;
};

export default CodeReviewSettingsPage;
