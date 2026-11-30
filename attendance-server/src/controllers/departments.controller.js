const Department = require('../models/Department');
const User = require('../models/User');
const Feedback = require('../models/Feedback');
const { audit, nameOf } = require('../utils/audit');

const isId = (v) => typeof v === 'string' && /^[a-f\d]{24}$/i.test(v);

// memberCount = active people; disabledCount = disabled people still linked to it.
// A department can be deleted only when nobody at all (active or disabled) is linked to it.
function publicDepartment(d, managerById, memberCount, disabledCount) {
  const m = d.manager ? managerById.get(String(d.manager)) : null;
  return {
    id: d._id,
    name: d.name,
    manager: m ? { id: m._id, name: m.name } : null,
    memberCount,
    disabledCount,
    canDelete: memberCount + disabledCount === 0,
  };
}

async function describe(departments) {
  const members = await User.find({ department: { $in: departments.map((d) => d._id) } }).select('department isActive');
  const managerIds = departments.map((d) => d.manager).filter(Boolean);
  const managers = managerIds.length ? await User.find({ _id: { $in: managerIds } }) : [];
  const managerById = new Map(managers.map((m) => [String(m._id), m]));
  return departments.map((d) => {
    const mine = members.filter((u) => String(u.department) === String(d._id));
    const active = mine.filter((u) => u.isActive).length;
    return publicDepartment(d, managerById, active, mine.length - active);
  });
}

// Checks the chosen manager and moves him into the department.
// Returns an error message, or null when it worked.
async function assignManager(department, managerId) {
  if (!isId(managerId)) return 'Invalid manager id';
  const user = await User.findById(managerId);
  if (!user || !user.isActive || user.role !== 'employee') {
    return 'The manager must be an active employee';
  }
  const other = await Department.findOne({ manager: user._id, _id: { $ne: department._id } });
  if (other) return `${user.name} already manages ${other.name}`;

  department.manager = user._id;
  user.department = department._id; // a manager is also a member of his own department
  await user.save();
  return null;
}

// GET /api/departments
async function list(req, res, next) {
  try {
    const departments = await Department.find().sort({ name: 1 });
    res.json({ departments: await describe(departments) });
  } catch (err) {
    next(err);
  }
}

// POST /api/departments  { name, managerId? }
async function create(req, res, next) {
  try {
    const b = req.body || {};
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    if (name.length < 2) return res.status(400).json({ error: 'Name must be at least 2 characters' });
    if (name.length > 60) return res.status(400).json({ error: 'Name is too long (60 characters max)' });

    let department;
    try {
      department = await Department.create({ name });
    } catch (err) {
      if (err.code === 11000) return res.status(409).json({ error: 'A department with this name already exists' });
      throw err;
    }

    if (b.managerId) {
      const error = await assignManager(department, b.managerId);
      if (error) {
        await Department.deleteOne({ _id: department._id }); // do not keep a half-created department
        return res.status(400).json({ error });
      }
      await department.save();
    }
    await audit(req, 'department.create', `Created department ${department.name}${department.manager ? ` with manager ${await nameOf(department.manager)}` : ''}`);
    res.status(201).json({ department: (await describe([department]))[0] });
  } catch (err) {
    next(err);
  }
}

// PATCH /api/departments/:id  { name?, managerId? }   (managerId: null removes the manager)
async function update(req, res, next) {
  try {
    const b = req.body || {};
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid department id' });
    const department = await Department.findById(req.params.id);
    if (!department) return res.status(404).json({ error: 'Department not found' });

    const oldName = department.name;
    const oldManager = String(department.manager || '');

    if (b.name !== undefined) {
      const name = typeof b.name === 'string' ? b.name.trim() : '';
      if (name.length < 2) return res.status(400).json({ error: 'Name must be at least 2 characters' });
      if (name.length > 60) return res.status(400).json({ error: 'Name is too long (60 characters max)' });
      department.name = name;
    }

    if (b.managerId === null) {
      department.manager = null;
    } else if (b.managerId !== undefined) {
      const error = await assignManager(department, b.managerId);
      if (error) return res.status(400).json({ error });
    }

    try {
      await department.save();
    } catch (err) {
      if (err.code === 11000) return res.status(409).json({ error: 'A department with this name already exists' });
      throw err;
    }

    const changes = [];
    if (department.name !== oldName) changes.push(`renamed from ${oldName}`);
    if (String(department.manager || '') !== oldManager) {
      changes.push(department.manager ? `manager is now ${await nameOf(department.manager)}` : 'manager removed');
    }
    if (changes.length > 0) await audit(req, 'department.update', `Department ${department.name}: ${changes.join(', ')}`);
    res.json({ department: (await describe([department]))[0] });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/departments/:id  (owner)
// Only an empty department can be deleted: nobody at all (active or disabled) may be linked to it.
async function remove(req, res, next) {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid department id' });
    const department = await Department.findById(req.params.id);
    if (!department) return res.status(404).json({ error: 'Department not found' });

    const members = await User.countDocuments({ department: department._id });
    if (members > 0) {
      return res.status(409).json({ error: `This department still has ${members} employee(s). Move them to another department first` });
    }

        await Department.deleteOne({ _id: department._id });
    await Feedback.collection.updateMany({ department: department._id }, { $set: { department: null } }); // old feedback keeps its text, only the department link is cleared
    await audit(req, 'department.delete', `Deleted department ${department.name}`);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

module.exports = { list, create, update, remove };