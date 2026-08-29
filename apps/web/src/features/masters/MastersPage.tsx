import { useEffect, useMemo, useState, type FormEvent } from 'react'

import {
  createMaster,
  deactivateMaster,
  getMasters,
  updateMaster,
  type MasterData,
  type MasterResource,
} from '../../lib/api'
import './MastersPage.css'

type MasterItem = {
  id: string
  name: string
  isActive: boolean
  [key: string]: unknown
}

const resources: Array<{
  id: MasterResource
  label: string
  singular: string
}> = [
  { id: 'categories', label: 'Categories', singular: 'Category' },
  { id: 'designs', label: 'Designs', singular: 'Design' },
  { id: 'sizes', label: 'Sizes', singular: 'Size' },
  { id: 'colors', label: 'Colors', singular: 'Color' },
  { id: 'packing-types', label: 'Packing types', singular: 'Packing type' },
  { id: 'workers', label: 'Workers', singular: 'Worker' },
  { id: 'stages', label: 'Production stages', singular: 'Stage' },
  { id: 'customers', label: 'Customers', singular: 'Customer' },
]

export function MastersPage() {
  const [data, setData] = useState<MasterData | null>(null)
  const [resource, setResource] = useState<MasterResource>('categories')
  const [editing, setEditing] = useState<MasterItem | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const resourceInfo = resources.find((item) => item.id === resource)!
  const items = useMemo(
    () => (data ? getResourceItems(data, resource) : []),
    [data, resource],
  )

  async function loadMasters() {
    try {
      setError('')
      setData(await getMasters())
    } catch (loadError) {
      setError(getErrorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadMasters()
  }, [])

  function switchResource(next: MasterResource) {
    setResource(next)
    setEditing(null)
    setShowForm(false)
    setError('')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')

    try {
      const payload = getFormPayload(resource, new FormData(event.currentTarget))
      if (editing) {
        await updateMaster(resource, editing.id, payload)
      } else {
        await createMaster(resource, payload)
      }
      await loadMasters()
      setEditing(null)
      setShowForm(false)
    } catch (saveError) {
      setError(getErrorMessage(saveError))
    } finally {
      setSaving(false)
    }
  }

  async function toggleActive(item: MasterItem) {
    setError('')
    try {
      if (item.isActive) {
        await deactivateMaster(resource, item.id)
      } else {
        await updateMaster(resource, item.id, { isActive: true })
      }
      await loadMasters()
    } catch (toggleError) {
      setError(getErrorMessage(toggleError))
    }
  }

  return (
    <div className="masters-page">
      <header className="masters-header">
        <div>
          <span className="eyebrow">Business setup</span>
          <h1>Master data</h1>
          <p>Stock aur production mein use hone wali basic lists manage karein.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(null)
            setShowForm(true)
          }}
        >
          Add {resourceInfo.singular}
        </button>
      </header>

      <div className="master-layout">
        <aside className="master-tabs" aria-label="Master types">
          {resources.map((item) => (
            <button
              key={item.id}
              className={resource === item.id ? 'active' : ''}
              type="button"
              onClick={() => switchResource(item.id)}
            >
              <span>{item.label}</span>
              <small>{data ? getResourceItems(data, item.id).length : 0}</small>
            </button>
          ))}
        </aside>

        <section className="master-content">
          <div className="master-title">
            <div>
              <span className="eyebrow">{resourceInfo.singular} master</span>
              <h2>{resourceInfo.label}</h2>
            </div>
            <span>{items.filter((item) => item.isActive).length} active</span>
          </div>

          {error && <div className="form-error" role="alert">{error}</div>}

          {loading ? (
            <p className="master-empty">Loading master data…</p>
          ) : items.length === 0 ? (
            <div className="master-empty">
              <strong>No {resourceInfo.label.toLowerCase()} yet</strong>
              <p>Add your first {resourceInfo.singular.toLowerCase()} to continue.</p>
            </div>
          ) : (
            <div className="master-list">
              {items.map((item) => (
                <article
                  className={`master-row ${item.isActive ? '' : 'inactive'}`}
                  key={item.id}
                >
                  <div className="master-main">
                    {resource === 'colors' && (
                      <span
                        className="color-swatch"
                        style={{
                          background:
                            typeof item.hex === 'string' ? item.hex : '#e8e5df',
                        }}
                      />
                    )}
                    <div>
                      <strong>{item.name}</strong>
                      <p>{getItemDetail(resource, item)}</p>
                    </div>
                  </div>
                  <div className="master-actions">
                    <span className={item.isActive ? 'status-active' : ''}>
                      {item.isActive ? 'Active' : 'Inactive'}
                    </span>
                    <button
                      className="text-button"
                      type="button"
                      onClick={() => {
                        setEditing(item)
                        setShowForm(true)
                      }}
                    >
                      Edit
                    </button>
                    <button
                      className="text-button"
                      type="button"
                      onClick={() => void toggleActive(item)}
                    >
                      {item.isActive ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {showForm && (
        <div className="form-overlay" role="presentation">
          <section className="master-form-panel" role="dialog" aria-modal="true">
            <div className="master-form-heading">
              <div>
                <span className="eyebrow">
                  {editing ? 'Update record' : 'New record'}
                </span>
                <h2>
                  {editing ? 'Edit' : 'Add'} {resourceInfo.singular}
                </h2>
              </div>
              <button
                className="close-button"
                type="button"
                aria-label="Close form"
                onClick={() => setShowForm(false)}
              >
                ×
              </button>
            </div>

            <form
              key={`${resource}-${editing?.id ?? 'new'}`}
              className="master-form"
              onSubmit={handleSubmit}
            >
              <MasterFields
                resource={resource}
                item={editing}
                categories={data?.categories ?? []}
                colors={data?.colors ?? []}
              />
              <div className="master-form-actions">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => setShowForm(false)}
                >
                  Cancel
                </button>
                <button type="submit" disabled={saving}>
                  {saving ? 'Saving…' : editing ? 'Save changes' : 'Add record'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}

function MasterFields({
  resource,
  item,
  categories,
  colors,
}: {
  resource: MasterResource
  item: MasterItem | null
  categories: MasterData['categories']
  colors: MasterData['colors']
}) {
  const selectedColorIds = Array.isArray(item?.colorIds)
    ? (item.colorIds as string[])
    : []

  return (
    <>
      {resource === 'designs' && (
        <label>
          Category
          <select
            name="categoryId"
            defaultValue={stringValue(item?.categoryId)}
            required
          >
            <option value="" disabled>Select category</option>
            {categories
              .filter((category) => category.isActive)
              .map((category) => (
                <option value={category.id} key={category.id}>
                  {category.name}
                </option>
              ))}
          </select>
        </label>
      )}

      <label>
        Name
        <input name="name" defaultValue={stringValue(item?.name)} required />
      </label>

      {(resource === 'categories' ||
        resource === 'designs' ||
        resource === 'colors') && (
        <label>
          Code {resource !== 'designs' && <small>Optional</small>}
          <input
            name="code"
            defaultValue={stringValue(item?.code)}
            required={resource === 'designs'}
          />
        </label>
      )}

      {resource === 'designs' && (
        <fieldset className="color-picker">
          <legend>
            Available colors <small>Optional — khali chhodne par sab colors allowed</small>
          </legend>
          {colors.filter((color) => color.isActive).length === 0 ? (
            <p className="color-picker-empty">
              Pehle Colors master mein colors add karein.
            </p>
          ) : (
            <div className="color-picker-grid">
              {colors
                .filter((color) => color.isActive)
                .map((color) => (
                  <label className="color-option" key={color.id}>
                    <input
                      type="checkbox"
                      name="colorIds"
                      value={color.id}
                      defaultChecked={selectedColorIds.includes(color.id)}
                    />
                    <span
                      className="color-swatch color-swatch-small"
                      style={{ background: color.hex ?? '#e8e5df' }}
                    />
                    {color.name}
                  </label>
                ))}
            </div>
          )}
        </fieldset>
      )}

      {resource === 'colors' && (
        <>
          <label>
            Display color <small>Optional</small>
            <input
              name="hex"
              type="color"
              defaultValue={stringValue(item?.hex) || '#a44f2c'}
            />
          </label>
          <NumberField name="sortOrder" label="Sort order" value={item?.sortOrder} />
        </>
      )}

      {resource === 'sizes' && (
        <NumberField name="sortOrder" label="Sort order" value={item?.sortOrder} />
      )}

      {resource === 'packing-types' && (
        <>
          <NumberField
            name="piecesPerGanda"
            label="Pieces per ganda"
            value={item?.piecesPerGanda ?? 4}
            min={1}
          />
          <NumberField
            name="gandaPerToda"
            label="Ganda per toda"
            value={item?.gandaPerToda}
            min={1}
          />
        </>
      )}

      {resource === 'workers' && (
        <>
          <label>
            Phone <small>Optional</small>
            <input name="phone" type="tel" defaultValue={stringValue(item?.phone)} />
          </label>
          <label>
            Address <small>Optional</small>
            <textarea name="address" defaultValue={stringValue(item?.address)} />
          </label>
        </>
      )}

      {resource === 'customers' && (
        <>
          <label>
            Phone <small>Optional</small>
            <input name="phone" type="tel" defaultValue={stringValue(item?.phone)} />
          </label>
          <label>
            Address <small>Optional</small>
            <textarea name="address" defaultValue={stringValue(item?.address)} />
          </label>
        </>
      )}

      {resource === 'stages' && (
        <NumberField name="sequence" label="Sequence" value={item?.sequence} />
      )}
    </>
  )
}

function NumberField({
  name,
  label,
  value,
  min = 0,
}: {
  name: string
  label: string
  value: unknown
  min?: number
}) {
  return (
    <label>
      {label}
      <input
        name={name}
        type="number"
        min={min}
        defaultValue={typeof value === 'number' ? value : min}
        required
      />
    </label>
  )
}

function getResourceItems(
  data: MasterData,
  resource: MasterResource,
): MasterItem[] {
  switch (resource) {
    case 'categories':
      return data.categories as MasterItem[]
    case 'designs':
      return data.designs as MasterItem[]
    case 'sizes':
      return data.sizes as MasterItem[]
    case 'colors':
      return data.colors as MasterItem[]
    case 'packing-types':
      return data.packingTypes as MasterItem[]
    case 'workers':
      return data.workers as MasterItem[]
    case 'stages':
      return data.stages as MasterItem[]
    case 'customers':
      return data.customers as MasterItem[]
  }
}

function getFormPayload(resource: MasterResource, form: FormData) {
  const name = String(form.get('name') ?? '').trim()

  switch (resource) {
    case 'categories':
      return { name, code: String(form.get('code') ?? '').trim() }
    case 'designs':
      return {
        name,
        code: String(form.get('code') ?? '').trim(),
        categoryId: String(form.get('categoryId') ?? ''),
        colorIds: form.getAll('colorIds').map(String),
      }
    case 'sizes':
      return { name, sortOrder: Number(form.get('sortOrder')) }
    case 'colors':
      return {
        name,
        code: String(form.get('code') ?? '').trim(),
        hex: String(form.get('hex') ?? ''),
        sortOrder: Number(form.get('sortOrder')),
      }
    case 'packing-types':
      return {
        name,
        piecesPerGanda: Number(form.get('piecesPerGanda')),
        gandaPerToda: Number(form.get('gandaPerToda')),
      }
    case 'workers':
      return {
        name,
        phone: String(form.get('phone') ?? '').trim(),
        address: String(form.get('address') ?? '').trim(),
      }
    case 'customers':
      return {
        name,
        phone: String(form.get('phone') ?? '').trim(),
        address: String(form.get('address') ?? '').trim(),
      }
    case 'stages':
      return { name, sequence: Number(form.get('sequence')) }
  }
}

function getItemDetail(resource: MasterResource, item: MasterItem) {
  switch (resource) {
    case 'categories':
    case 'colors':
      return stringValue(item.code) || 'No code'
    case 'designs': {
      const colorCount = Array.isArray(item.colorIds) ? item.colorIds.length : 0
      const colorLabel =
        colorCount > 0 ? `${colorCount} colors` : 'All colors allowed'
      return `${stringValue((item.category as { name?: string })?.name)} · ${stringValue(item.code)} · ${colorLabel}`
    }
    case 'sizes':
      return `Sort order ${String(item.sortOrder)}`
    case 'packing-types':
      return `${String(item.gandaPerToda)} ganda × ${String(item.piecesPerGanda)} pieces`
    case 'workers':
    case 'customers':
      return stringValue(item.phone) || 'No phone number'
    case 'stages':
      return `Sequence ${String(item.sequence)}`
  }
}

function stringValue(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong'
}
