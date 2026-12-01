# Disposable resources

Give each run unique identities and isolated data even when infrastructure is shared. Register cleanup as each resource is acquired so a later setup failure triggers cleanup for verified run-owned resources. Record exact resources created by the run, including partial setup, and use scoped credentials where possible. Before cleanup verify identity and ownership; never delete by broad prefix or assumption. On interruption or uncertain ownership preserve resources and report exact residue for later authorized cleanup. Avoid exposing credentials in records.
