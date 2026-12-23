require_relative "add-tag"
Dir.chdir(File.expand_path("..", __dir__))

def check(condition)
  raise "Tag workflow check failed" unless condition
end

source = File.read("_data/tags.yml")
categories = YAML.safe_load_file("_data/categories.yml")
workflow = YAML.safe_load_file(".github/workflows/add-tag.yml")
# YAML 1.1 reads the GitHub Actions key "on" as true.
options = (workflow["on"] || workflow[true]).dig("workflow_dispatch", "inputs", "section", "options")
check(options == categories.map { |row| row.fetch("id") })

options.each do |section|
  updated, id = add_tag(source, categories, section, 'A "quoted" tag: #1', "Extras, extra, extras")
  tags = YAML.safe_load(updated)
  index = tags.index { |tag| tag["id"] == id }
  check(tags[index] == {"id" => id, "name" => 'A "quoted" tag: #1', "category" => section, "aliases" => ["Extras", "extra"]})
  check(tags[index + 1]["general"] && tags[index + 1]["category"] == section)
end
[[options.first, "General"], [options.first, YAML.safe_load(source).first["name"].upcase],
 ["missing", "Other"], [options.first, "one\ntwo"], [options.first, "one,two"]].each do |section, name|
  begin
    add_tag(source, categories, section, name, "")
    raise "Invalid tag accepted"
  rescue ArgumentError
    next
  end
end
puts "Checked tag insertion in all sections and rejection of invalid names."
