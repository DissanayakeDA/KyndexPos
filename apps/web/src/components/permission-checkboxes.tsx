import {
  ASSIGNABLE_PERMISSIONS,
  type Permission,
  PERMISSION_DETAILS,
  ROLE_DEFAULT_PERMISSIONS,
  type Role,
} from '@kyndex-pos/shared-contracts';

/**
 * The role's default permissions (always on) and the extra ones an admin can grant.
 * Submits the selected extras as repeated `permissions` fields.
 */
export function PermissionCheckboxes({
  role,
  granted = [],
  disabled = false,
}: {
  role: Role;
  granted?: readonly Permission[];
  disabled?: boolean;
}) {
  const defaults = ROLE_DEFAULT_PERMISSIONS[role];
  const assignable = ASSIGNABLE_PERMISSIONS[role];
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div>
        <div className="field__label" style={{ marginBottom: 6 }}>
          Included with the role
        </div>
        <div className="form-grid" style={{ gap: 8 }}>
          {defaults.map((permission) => (
            <label key={permission} className="checkbox checkbox--disabled">
              <input type="checkbox" checked disabled readOnly />
              <span>
                {PERMISSION_DETAILS[permission].label}
                <small>{PERMISSION_DETAILS[permission].description}</small>
              </span>
            </label>
          ))}
        </div>
      </div>
      {assignable.length > 0 ? (
        <div>
          <div className="field__label" style={{ marginBottom: 6 }}>
            Extra permissions
          </div>
          <div className="form-grid" style={{ gap: 8 }}>
            {assignable.map((permission) => (
              <label
                key={permission}
                className={`checkbox${disabled ? ' checkbox--disabled' : ''}`}
              >
                <input
                  type="checkbox"
                  name="permissions"
                  value={permission}
                  defaultChecked={granted.includes(permission)}
                  disabled={disabled}
                />
                <span>
                  {PERMISSION_DETAILS[permission].label}
                  <small>{PERMISSION_DETAILS[permission].description}</small>
                </span>
              </label>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
