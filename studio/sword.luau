-- The test scene's sword prop: five welded parts parented under AnimHarnessR15.Sword, gripped in
-- RightHand. Run in Play mode (Server) to rebuild it for a session, or in Edit mode and save the place
-- to persist it. It is scene furniture, not an AnimHarness clip; the animation itself assumes no weapon.
local rig = workspace:FindFirstChild("AnimHarnessR15")
assert(rig, "AnimHarnessR15 is not in Workspace")
local hand = rig:FindFirstChild("RightHand")
assert(hand, "AnimHarnessR15 has no RightHand")
local old = rig:FindFirstChild("Sword")
if old then old:Destroy() end

local sword = Instance.new("Model")
sword.Name = "Sword"
local grip = CFrame.Angles(-math.pi / 2, 0, 0) -- blade along the hand's -Z

local function add(name, size, rel, color, material)
  local part = Instance.new("Part")
  part.Name = name
  part.Size = size
  part.CFrame = hand.CFrame * rel
  part.Color = color
  part.Material = material
  part.Anchored = false
  part.CanCollide = false
  part.Massless = true
  part.TopSurface = Enum.SurfaceType.Smooth
  part.BottomSurface = Enum.SurfaceType.Smooth
  local weld = Instance.new("WeldConstraint")
  weld.Part0 = hand
  weld.Part1 = part
  weld.Parent = part
  part.Parent = sword
  return part
end

add("Handle", Vector3.new(0.16, 0.8, 0.18), CFrame.new(0, 0, 0.05) * grip, Color3.fromRGB(24, 18, 14), Enum.Material.Wood)
add("Guard", Vector3.new(0.56, 0.08, 0.24), CFrame.new(0, 0, -0.36) * grip, Color3.fromRGB(196, 150, 48), Enum.Material.Metal)
local blade = add("Blade", Vector3.new(0.08, 3, 0.22), CFrame.new(0, 0, -1.9) * grip, Color3.fromRGB(222, 232, 245), Enum.Material.Metal)
add("Tip", Vector3.new(0.06, 0.36, 0.16), CFrame.new(0, 0, -3.58) * grip, Color3.fromRGB(245, 252, 255), Enum.Material.Neon)
add("Edge", Vector3.new(0.085, 2.9, 0.035), CFrame.new(0, -0.115, -1.9) * grip, Color3.fromRGB(92, 214, 255), Enum.Material.Neon)

local a0 = Instance.new("Attachment")
a0.Name = "Trail0"
a0.Position = Vector3.new(0, -1.4, 0)
a0.Parent = blade
local a1 = Instance.new("Attachment")
a1.Name = "Trail1"
a1.Position = Vector3.new(0, 1.4, 0)
a1.Parent = blade
local trail = Instance.new("Trail")
trail.Name = "Trail"
trail.Attachment0 = a0
trail.Attachment1 = a1
trail.Color = ColorSequence.new(Color3.fromRGB(0, 100, 219))
trail.LightEmission = 0.6
trail.LightInfluence = 0
trail.Lifetime = 0.18
trail.WidthScale = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.7), NumberSequenceKeypoint.new(1, 0) })
trail.Transparency = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.45), NumberSequenceKeypoint.new(1, 1) })
trail.Parent = blade

sword.Parent = rig
return string.format("sword rebuilt: %d parts, grip %.2f studs ahead of the hand", #sword:GetChildren(), 0.05)
